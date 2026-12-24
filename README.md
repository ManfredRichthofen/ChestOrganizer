# Chest Organizer - Minecraft Bedrock Add-on

A Minecraft Bedrock add-on that automatically organizes chest contents when you close them, keeping your storage neat and tidy!

![pack_icon](pack_icon.png)

## Features

- **Automatic Organization**: Chests are automatically organized as soon as you close them
- **Smart Item Grouping**: Items of the same type are grouped together and sorted alphabetically
- **Stack Combining**: Partial stacks of the same item are automatically combined
- **Manual Organization**: Use chat commands to organize multiple chests at once
- **Quick Deposit**: Sneak and use a chest to move matching items from your inventory into it
- **Lightweight**: Minimal performance impact on your world

## Requirements

- Minecraft Bedrock Edition 26.70 or higher
- World with "Beta APIs" experiments enabled
- Behavior Packs enabled in world settings

## Installation

### 1. Download the Add-on

Download the [`ChestOrganizer.mcaddon`](https://github.com/erielmiquilino/ChestOrganizer/releases/tag/1.0.0) file from releases.

### 2. Install in Minecraft

1. Double-click the `.mcaddon` file (Minecraft will open automatically)
2. The add-on will be imported into the game
3. You'll see a confirmation message that the add-on was imported successfully

### 3. Activate in a World

#### For New Worlds

1. Create a new world
2. Go to "World Settings" > "Add-Ons"
3. Enable "Chest Organizer" in the "Behavior Packs" section
4. Make sure "Beta APIs" is enabled in "Experiments" if prompted
5. Create the world

#### For Existing Worlds

1. Select your world and click "Edit"
2. Go to "Settings" > "Add-Ons"
3. Enable "Chest Organizer" in the "Behavior Packs" section
4. Make sure "Beta APIs" is enabled in "Experiments" if prompted
5. Save and enter the world

## How It Works

### Automatic Organization

1. **Detection**: The add-on detects when you close a chest
2. **Organization**: It organizes the contents right away, or once the last player closes the chest if several have it open
3. **Sorting**: Items are grouped by type and sorted alphabetically
4. **Stack Combination**: Partial stacks of the same item are automatically combined

### Manual Organization Commands

You can also organize chests manually using chat commands:

- Type `!organize` in chat
- Type `!organizar` in chat (Portuguese support)

This will organize all chests within a 5-block radius of your current position.

### Quick Deposit

Sneak and use (right-click, or tap on touch) a chest. Items in your inventory that stack with something already in the chest are moved into it, without opening it. The chest is then organized.

- Your hotbar, locked items and unstackable items such as tools are never moved
- Anything that doesn't fit stays in your inventory
- While you hold a block or an item that does something to a chest, such as an axe, bucket, sign or honeycomb, sneaking works as usual

### Organization Rules

1. **Item Grouping**: All items of the same type are placed together
2. **Alphabetical Sorting**: Items are sorted alphabetically by their type ID
3. **Stack Optimization**: Partial stacks are combined when possible
4. **Space Efficiency**: Items are placed in the most space-efficient way possible

## Supported Chest Types

- Regular Chests (`minecraft:chest`)
- Trapped Chests (`minecraft:trapped_chest`)
- Copper Chests
- Add-on chests with `chest` as a word in their ID, such as `iron_chest` or `gold_chest` from any add-on (including Bedrock Reimagined)

Ender chests, chest boats and chest minecarts are ignored. Chests containing locked items are skipped, since add-ons often use those as menu buttons.

## Chat Messages

The add-on provides feedback through chat messages:

- `§a[Organizer] Chest organized` - Shown above the hotbar instead of in chat, only when closing a chest actually changed its contents
- `§a[Organizer] X chest(s) organized!` - When using manual organization command
- `§c[Organizer] No chests found nearby!` - When no chests are found near you during manual organization

## Technical Details

### How Detection Works

- The add-on listens for the game's container open and close events
- Some add-on chests may not fire a close event. Those are organized when the player is more than 6 blocks away, checked every second (20 ticks)
- Invalid players are automatically cleaned up from the tracking system

### Performance Considerations

- The add-on runs a lightweight check every second
- Only tracks players who have recently opened chests
- Automatically cleans up data for players who leave the game
- Minimal impact on server performance

## Limitations

- **Experimental Features**: Requires "Beta APIs" to be enabled in world experiments
- **Version Requirement**: Only works with Minecraft Bedrock 26.70 or higher
- **Detection Delay**: Add-on chests that don't fire a close event are only organized once you walk away
- **Range Limit**: Manual organization command works within a 5-block radius

## Troubleshooting

### Add-on Not Working

1. **Check Experiments**: Make sure "Beta APIs" is enabled in your world's experiments
2. **Check Version**: Ensure you're running Minecraft Bedrock 26.70 or higher
3. **Check Activation**: Verify the add-on is enabled in your world's behavior packs
4. **Restart World**: Try leaving and rejoining the world

### Chests Not Organizing

1. **Distance Check**: For add-on chests, try moving more than 6 blocks away from the chest
2. **Chest Type**: Verify you're using a supported chest type (see above)
3. **Permissions**: Ensure you have permission to interact with chests in the world

### Manual Command Not Working

1. **Spelling**: Make sure you're typing `!organize` or `!organizar` correctly
2. **Proximity**: Ensure there are chests within 5 blocks of your position
3. **Chat Permissions**: Verify you have permission to use chat commands

## Development

This add-on is built using:

- Minecraft Bedrock Script API
- JavaScript ES6 modules
- Beta APIs for advanced functionality

### File Structure

```text
ChestOrganizer/
├── manifest.json          # Add-on manifest and metadata
├── pack_icon.png          # Add-on icon
├── scripts/
│   └── main.js           # Main script with organization logic
└── README.md             # This documentation
```

### Building and Releasing

GitHub Actions builds `ChestOrganizer.mcaddon` on every push to `main` and every pull request. To build it locally, run `.github/scripts/build.ps1` in PowerShell.

To release a version:

1. Update all the version numbers for the pack in `manifest.json`
2. Commit and push to `main`

This creates a GitHub release and tag for the new version, with the add-on attached. Pushes that don't change the version only build it.

## Contributing

Feel free to submit issues, feature requests, or pull requests to improve this add-on!

## License

This project is open source. Feel free to use, modify, and distribute as needed.

---

**Enjoy your organized chests!** 📦✨
