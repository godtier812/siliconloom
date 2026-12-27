# pdk/sky130

`sky130.json` holds the SKY130 factory data that this project uses: three gates with their pins and functions, four metal layers, and the vias between them. All lengths are in nanometers.

It is a trimmed and rearranged copy of eight files from the official [sky130_fd_sc_hd](https://github.com/google/skywater-pdk-libs-sky130_fd_sc_hd) library, copyright 2020 The SkyWater PDK Authors, Apache License 2.0. The full license is in `LICENSE`. The JSON file names the commit and the SHA-256 of every file it was made from.

`pnpm pdk:make` makes it again. Do not edit it by hand.
