# Record a scene without keyboard input

Put `record <dir> <frames> [<width> <height> [png]]` on the last line of a scene.
Vim3D starts at frame 0, applies animation once per captured frame, and exits
after writing exactly the requested count on a successful run. It writes
binary RGB PPM files named `frame000000.ppm`, `frame000001.ppm`, and so on (or
PNG files, `frame000000.png` …, when the line ends in `png`: smaller, and opened
by anything; PPM is quicker to write),
without the editor terminal, axes, or selection overlay. Use positive integers
and pass both dimensions for a predictable output size; otherwise Vim3D takes
the current dimensions.

Recording is not paced like real-time playback. If you want a 30 fps clip,
prepare channels with one sample per output frame and tell your encoder to
play the image sequence at 30 fps.

## Run the example

From the repository root, choose an empty output directory (the demo is set to
`out`). Vim3D does not create it and can overwrite existing same-named frames:

```sh
mkdir -p out
./src/vim3d scenes/record-demo
```

On success the demo exits with status 0, prints `recorded 101 frames`, and
produces `out/frame000000.ppm` through `out/frame000100.ppm` at 320×240.

Optionally, with FFmpeg installed, encode the result:

```sh
ffmpeg -framerate 30 -i out/frame%06d.ppm -frames:v 101 -pix_fmt yuv420p out/demo.mp4
```

## Off screen

`record` draws into an off-screen buffer of the size asked for, with Vim3D's
window hidden, so no window shows and the size is not limited by the screen
(`record out 30 3840 2160` works on a laptop). Frames are drawn as fast as
OpenGL can. Where OpenGL cannot make the buffer, `record` falls back to drawing
in the window at that size; `VIM3D_RECORD_WINDOW=1` asks for the window anyway.

It still needs OpenGL, and so a display: a desktop, or on Linux with none, Xvfb.
Exporting needs neither: see `--no-window` in [export](export.md).

## Linux without a desktop

The recorder needs an X display for its OpenGL context. Use Xvfb to provide a
virtual one, and Mesa software rendering if no GPU is available:

```sh
sudo apt-get install xvfb xauth libgl1-mesa-dri
mkdir -p out
xvfb-run -a -s '-screen 0 1280x1024x24' \
  env LIBGL_ALWAYS_SOFTWARE=1 ./src/vim3d scenes/record-demo
```

The frames' size does not depend on the virtual screen's. Only when `record`
falls back to the window (above) must the screen be large enough; it then
reports a window-size mismatch (exit 2). If it reports `record: cannot write ...`
(exit 1), check that the directory exists and is writable.

## Check the scene first

`./src/vim3d --check scene` finds misspelled commands, wrong arguments, missing
names and missing files without opening a window. With `strict` as a scene's first
line, a recording with a problem stops (exit 2) before writing any frame.

## Verify a recording

Use an empty directory to rule out stale frames. Check the process exit code,
the expected first and last frame names, the count, and the image dimensions;
also open frame files to check the actual scene and motion. A successful
exit does not prove that every scene command ran as intended. With generated
scenes, use a process timeout: invalid commands and unreadable scene files
can leave an interactive window open rather than trigger the recorder.
