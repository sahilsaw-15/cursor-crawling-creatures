# Cursor Crawling Creatures

A Windows desktop application, written in Python, that displays animated creatures which follow the mouse cursor. It includes 13 creatures, each available as a flat 2D drawing (Basic) and a 3D model (Advanced). Up to 10 creatures can be active at the same time.

![All 13 creatures in 2D and 3D: night dragon, tar fiend, web runner, coral snake, gecko, crocodile, tarantula, centipede, sea turtle, butterfly, koi fish, octopus and bee, plus the night dragon flying and breathing fire](creatures.png)

## Requirements

- Windows (tested on Windows 11)
- Python (tested with 3.13)
- PySide6 (tested with 6.12.1), which needs several hundred MB of disk space
- Working graphics acceleration for the 3D creatures; without it, only the 2D versions are shown

## Installation

1. Download the repository (**Code > Download ZIP**) and unzip it, or clone it:

   ```
   git clone https://github.com/sahilsaw-15/cursor-crawling-creatures.git
   ```

2. Open a terminal in the folder that contains `creature.py`.
3. Install the dependency:

   ```
   python -m pip install -r requirements.txt
   ```

## Usage

Start the application:

```
python creature.py
```

The picker window opens. Press **+ Add** on a creature to place it on the desktop.

To stop the application, close the picker window or press Ctrl+C in the terminal. To keep the creatures running without the picker in view, minimize the window.

### Controls

| Control | Function |
| --- | --- |
| **+ Add**, **+**, **−** | Add or remove a creature |
| **Basic / Advanced** | Switch between the 2D and 3D version |
| **Color** | Choose one of ten color schemes, set a main and a second color, or press **Randomize** |
| **Duplicates** | Set the color of further copies of a creature: **Random**, **Same color** or **I choose** |
| Bottom bar | Shows the active creatures; click one to change its colors or remove it |
| **Clear** | Remove all creatures |

The night dragon also responds to the mouse: it flies while the wheel is turned, lands a few seconds later, and breathes fire on a left click.

The selection is saved in `my_creatures.json` next to `creature.py` and restored at the next start.

## Privacy

To control the night dragon, the application listens for mouse wheel and left click events across Windows. These events are not blocked, stored or sent.

## Known limitations

- Only Windows is supported, because the wheel and click detection uses Windows functions.
- With several screens, the creatures appear only on the screen that contains the cursor, and move when the cursor changes screens.
- Tested on one computer, with two screens and Intel graphics.
- Not tested over full-screen games or videos.

## Troubleshooting

**"PySide6 could not be loaded"**: PySide6 is not installed in the Python version that runs the application. The message includes the install command for that version. In VS Code, use **Python: Select Interpreter** to choose the Python version that has PySide6.

**"The folder ... is missing"**: the `creatures` folder must be in the same folder as `creature.py`.

## Credits

3D rendering uses [three.js](https://threejs.org) (MIT license).
