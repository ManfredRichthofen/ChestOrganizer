import { world, system, BlockTypes, ItemLockMode } from '@minecraft/server';

// Matches vanilla and add-on chests by name, e.g. minecraft:chest, minecraft:copper_chest,
// anyaddon:iron_chest, anyaddon:gold_chest. The namespace is ignored.
const EXCLUDED_WORDS = ['ender', 'boat', 'raft', 'minecart'];

function isChestId(typeId) {
    const words = typeId.split(':').pop().toLowerCase().split(/[_.\-]/);
    return words.includes('chest') && !words.some(word => EXCLUDED_WORDS.includes(word));
}

function getInventory(blockOrEntity) {
    return blockOrEntity.getComponent('minecraft:inventory')?.container;
}

// Add-on chests may store items in a hidden entity instead of the block itself.
// Bedrock Reimagined uses 5fs_br:chest_entity, 5fs_br:ore_chest_entity and 5fs_br:double_chest_entity.
function findStorageEntity(block) {
    const storage = block.dimension.getEntitiesAtBlockLocation(block.location)
        .find(entity => !entity.typeId.startsWith('minecraft:') && getInventory(entity));
    if (storage) {
        return storage;
    }
    // A double chest has one entity for two blocks, so it may be in the other half
    const { x, y, z } = block.location;
    return block.dimension.getEntities({
        location: { x: x + 0.5, y: y, z: z + 0.5 },
        maxDistance: 1.1,
        closest: 5
    }).find(entity => isChestId(entity.typeId) && entity.typeId.includes('double') && getInventory(entity));
}

function getChestContainer(block) {
    if (!isChestId(block.typeId)) {
        return undefined; // Chest was broken or replaced
    }
    const container = getInventory(block);
    if (container) {
        return container;
    }
    const storage = findStorageEntity(block);
    return storage && getInventory(storage);
}

// Function to organize items by type
function organizeItems(items) {
    // Remove undefined/null items
    const validItems = items.filter(item => item && item.typeId);
    
    // Group items by type
    const groupedItems = {};
    validItems.forEach(item => {
        const typeId = item.typeId;
        if (!groupedItems[typeId]) {
            groupedItems[typeId] = [];
        }
        groupedItems[typeId].push(item);
    });
    
    // Combine stacks of the same type
    const combinedItems = [];
    Object.values(groupedItems).forEach(itemGroup => {
        itemGroup.forEach(item => {
            // Look for a stack the game allows merging with (same type, name, effects and data)
            const existingStack = combinedItems.find(existing => 
                existing.amount < existing.maxAmount &&
                existing.isStackableWith(item)
            );
            
            if (existingStack) {
                const spaceAvailable = existingStack.maxAmount - existingStack.amount;
                const amountToAdd = Math.min(spaceAvailable, item.amount);
                existingStack.amount += amountToAdd;
                
                // If there's still item left, create new stack
                if (item.amount > amountToAdd) {
                    const newItem = item.clone(); // Keeps names, effects and custom data
                    newItem.amount = item.amount - amountToAdd;
                    combinedItems.push(newItem);
                }
            } else {
                combinedItems.push(item);
            }
        });
    });
    
    // Sort by item name
    return combinedItems.sort((a, b) => a.typeId.localeCompare(b.typeId));
}

// Replace everything in a container. slots[i] goes in slot i; missing entries are left empty.
function writeContainer(container, slots) {
    for (let i = 0; i < container.size; i++) {
        container.setItem(i, undefined);
    }
    slots.forEach((item, index) => {
        if (item) {
            container.setItem(index, item);
        }
    });
}

// Put the original items back after a failed write, saving as many as possible
function restoreContainer(container, originalSlots) {
    originalSlots.forEach((item, index) => {
        try {
            container.setItem(index, item);
        } catch (error) {
            console.error(`Could not restore slot ${index} (${item?.typeId} x${item?.amount}):`, error);
        }
    });
}

// Function to organize a chest's container
function organizeContainer(container) {
    try {
        if (!container) {
            return false;
        }
        
        // Collect all items, remembering their original slots
        const originalSlots = [];
        for (let i = 0; i < container.size; i++) {
            originalSlots.push(container.getItem(i));
        }
        const items = originalSlots.filter(item => item);
        
        // Locked items are usually add-on UI buttons or fillers that must stay in their slots
        if (items.some(item => item.lockMode !== ItemLockMode.none)) {
            return false;
        }
        
        // Work out the result on copies before touching the chest
        const organizedItems = organizeItems(items.map(item => item.clone()));
        
        try {
            writeContainer(container, organizedItems);
        } catch (error) {
            restoreContainer(container, originalSlots);
            throw error;
        }
        
        return true;
    } catch (error) {
        console.warn('Error organizing chest:', error);
        return false;
    }
}

// Both halves of a vanilla double chest expose the same 54-slot container. After one half is
// sorted, the other half has identical contents. Skipping a match is always safe: it's already sorted.
function isOtherHalfOfSortedChest(entry, sortedEntries) {
    const { block, container } = entry;
    if (!block || container.size <= 27) {
        return false;
    }
    return sortedEntries.some(other => {
        if (!other.block || other.block.typeId !== block.typeId || other.container.size !== container.size) {
            return false;
        }
        const a = block.location;
        const b = other.block.location;
        if (a.y !== b.y || Math.abs(a.x - b.x) + Math.abs(a.z - b.z) !== 1) {
            return false;
        }
        for (let i = 0; i < container.size; i++) {
            const itemA = container.getItem(i);
            const itemB = other.container.getItem(i);
            if (itemA?.typeId !== itemB?.typeId || itemA?.amount !== itemB?.amount || itemA?.nameTag !== itemB?.nameTag) {
                return false;
            }
        }
        return true;
    });
}

// Chests that players have opened, keyed by player and chest so one player can have several
const openedChests = new Map();

function trackOpenedChest(player, dimension, location, getContainer) {
    const { x, y, z } = location;
    const key = [player.id, dimension.id, Math.floor(x), Math.floor(y), Math.floor(z)].join('|');
    openedChests.set(key, { player, getContainer, location });
}

// --- Quick deposit: sneak + use a chest to move matching items into it ---

const HOTBAR_SIZE = 9;
const DEPOSIT_COOLDOWN_TICKS = 10;

// Items that do something when used on or against a chest, besides blocks (which are detected
// automatically). They keep their normal sneak behavior.
// Matched as a word in the ID, so add-on items such as palm_sign or cobalt_axe are covered too.
const USABLE_ITEM_WORDS = [
    'axe', 'honeycomb', 'bucket', 'sign', 'banner', 'cushion', 'painting', 'boat', 'raft', 'minecart', 'berries'
];
// Matched as the full ID without the namespace
const USABLE_ITEM_NAMES = [
    'redstone', 'string', 'repeater', 'comparator', 'sugar_cane', 'armor_stand', 'end_crystal',
    'flint_and_steel', 'fire_charge', 'firework_rocket'
];
// Harvested crops share their ID with the crop block but can't be placed
const UNPLACEABLE_CROPS = ['minecraft:wheat', 'minecraft:beetroot'];

// Last tick each player triggered a deposit, so holding the button only deposits once
const lastDepositTicks = new Map();

// True for items that need sneak + use themselves, such as placing a hopper against the chest
function isUsableOnChest(typeId) {
    const name = typeId.split(':').pop();
    if (USABLE_ITEM_NAMES.includes(name) || name.endsWith('_spawn_egg')) {
        return true;
    }
    if (name.split('_').some(word => USABLE_ITEM_WORDS.includes(word))) {
        return true;
    }
    return !UNPLACEABLE_CROPS.includes(typeId) && BlockTypes.get(typeId) !== undefined;
}

function isDepositGesture(player, heldItem) {
    return player.isSneaking && (!heldItem || !isUsableOnChest(heldItem.typeId));
}

// Moves inventory items that stack with something already in the chest. The hotbar, locked items
// and unstackable items such as tools are never touched.
function depositMatchingItems(player, chest) {
    const result = { moved: 0, matched: false, full: false };
    const inventory = getInventory(player);
    
    const chestItems = [];
    for (let i = 0; i < chest.size; i++) {
        const item = chest.getItem(i);
        if (item) {
            chestItems.push(item);
        }
    }
    // Same rule as organizing: locked items mean the add-on is using slots for its own menu
    if (chestItems.some(item => item.lockMode !== ItemLockMode.none)) {
        return result;
    }
    
    for (let slot = HOTBAR_SIZE; slot < inventory.size; slot++) {
        const item = inventory.getItem(slot);
        if (!item || item.lockMode !== ItemLockMode.none || !chestItems.some(other => other.isStackableWith(item))) {
            continue;
        }
        result.matched = true;
        inventory.transferItem(slot, chest);
        
        // Count what actually left the slot; anything that didn't fit stays there
        const remaining = inventory.getItem(slot)?.amount ?? 0;
        result.moved += item.amount - remaining;
        if (remaining > 0) {
            result.full = true;
        }
    }
    return result;
}

// Returns true if the interaction was a deposit, in which case the chest shouldn't open
function handleDepositGesture(eventData, getContainer, onDeposited) {
    const { player, itemStack } = eventData;
    if (eventData.cancel || !isDepositGesture(player, itemStack)) {
        return false;
    }
    eventData.cancel = true;
    
    const lastTick = lastDepositTicks.get(player.id);
    lastDepositTicks.set(player.id, system.currentTick);
    if (lastTick !== undefined && system.currentTick - lastTick < DEPOSIT_COOLDOWN_TICKS) {
        return true;
    }
    
    // Containers can't be modified inside a before event, so defer to the next tick
    system.run(() => {
        try {
            const container = getContainer();
            if (!container) {
                player.onScreenDisplay.setActionBar('§c[Organizer] Can\'t deposit into this chest');
                return;
            }
            const { moved, matched, full } = depositMatchingItems(player, container);
            if (moved > 0) {
                onDeposited();
                player.playSound('random.pop');
                player.onScreenDisplay.setActionBar(`§a[Organizer] Deposited ${moved} item(s)${full ? ' §e- chest is full' : ''}`);
            } else if (matched) {
                player.onScreenDisplay.setActionBar('§e[Organizer] Chest is full');
            } else {
                player.onScreenDisplay.setActionBar('§7[Organizer] No matching items to deposit');
            }
        } catch (error) {
            console.warn('Error depositing items:', error);
        }
    });
    return true;
}

world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    lastDepositTicks.delete(playerId);
});

// Event listener for when a player interacts with a block
world.beforeEvents.playerInteractWithBlock.subscribe((eventData) => {
    const { player, block } = eventData;
    
    // Check if it's a chest
    if (isChestId(block.typeId)) {
        const getContainer = () => getChestContainer(block);
        const track = () => trackOpenedChest(player, block.dimension, block.location, getContainer);
        
        // A chest that was deposited into is organized later, just like one that was opened
        if (!handleDepositGesture(eventData, getContainer, track)) {
            track();
        }
    }
});

// Some add-on chests are entities, so interacting with them doesn't hit a block
world.beforeEvents.playerInteractWithEntity.subscribe((eventData) => {
    const { player, target } = eventData;
    
    if (isChestId(target.typeId)) {
        const getContainer = () => getInventory(target);
        const track = () => trackOpenedChest(player, target.dimension, target.location, getContainer);
        
        if (!handleDepositGesture(eventData, getContainer, track)) {
            track();
        }
    }
});

// System to detect when chest is closed
system.runInterval(() => {
    const playersToNotify = new Set(); // One message per player, even if several chests were sorted
    
    for (const [key, chestData] of openedChests.entries()) {
        const { player, getContainer, location } = chestData;
        
        try {
            // Check if player still exists and is near the chest
            const distance = Math.sqrt(
                Math.pow(player.location.x - location.x, 2) +
                Math.pow(player.location.y - location.y, 2) +
                Math.pow(player.location.z - location.z, 2)
            );
            
            // If player moved too far away (chest closed) or no longer exists
            if (distance > 6 || !player.isValid) {
                // Organize the chest
                const success = organizeContainer(getContainer());
                
                if (success && player.isValid) {
                    playersToNotify.add(player);
                }
                
                // Remove from list
                openedChests.delete(key);
            }
        } catch (error) {
            // Remove invalid players
            openedChests.delete(key);
        }
    }
    
    playersToNotify.forEach(player => {
        player.sendMessage('§a[Organizer] Chest organized automatically!');
    });
}, 20); // Run every second (20 ticks)

// Manual command to organize (optional)
world.beforeEvents.chatSend.subscribe((eventData) => {
    const { sender: player, message } = eventData;
    
    if (message === '!organizar' || message === '!organize') {
        eventData.cancel = true;
        
        // Containers can't be modified inside a before event, so defer to the next tick
        system.run(() => {
            // Look for nearby chest
            const playerLoc = player.location;
            const nearbyContainers = [];
            const storageEntities = new Map(); // Keyed by ID so each entity is organized once
        
            // Check blocks in a 3x3x3 radius
            for (let x = -2; x <= 2; x++) {
                for (let y = -1; y <= 1; y++) {
                    for (let z = -2; z <= 2; z++) {
                        try {
                            const block = player.dimension.getBlock({
                                x: Math.floor(playerLoc.x) + x,
                                y: Math.floor(playerLoc.y) + y,
                                z: Math.floor(playerLoc.z) + z
                            });
                        
                            if (block && isChestId(block.typeId)) {
                                const container = getInventory(block);
                                const storage = container ? undefined : findStorageEntity(block);
                                if (container) {
                                    nearbyContainers.push({ block, container });
                                } else if (storage) {
                                    storageEntities.set(storage.id, storage);
                                }
                            }
                        } catch (error) {
                            // Ignore invalid blocks
                        }
                    }
                }
            }
        
            // Chests that are entities
            for (const entity of player.dimension.getEntities({ location: playerLoc, maxDistance: 3 })) {
                if (isChestId(entity.typeId)) {
                    storageEntities.set(entity.id, entity);
                }
            }
            storageEntities.forEach(entity => nearbyContainers.push({ container: getInventory(entity) }));
        
            if (nearbyContainers.length > 0) {
                const sortedEntries = [];
                nearbyContainers.forEach(entry => {
                    if (!isOtherHalfOfSortedChest(entry, sortedEntries) && organizeContainer(entry.container)) {
                        sortedEntries.push(entry);
                    }
                });
            
                player.sendMessage(`§a[Organizer] ${sortedEntries.length} chest(s) organized!`);
            } else {
                player.sendMessage('§c[Organizer] No chests found nearby!');
            }
        });
    }
});

console.log('Chest Organizer Add-on loaded successfully!');