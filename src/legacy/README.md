# Input recordings from 462b30c

Version 1 links store button and axis histories at 120 Hz. The verification fields include the exact final tick, height and score. Changes to the old motion or hit calculations can make a valid link fail verification. This directory isolates those rules for decoding and seeking historical flights. The browser loads them on demand. They never receive live controls. A race against one of these recordings is an exhibition with no time or score comparison.

The fixtures were exported on the base commit before the rework. The tests that specify the former guided controls and landing timings still run on this decoder. New games, including a rematch, use the simulator in `src/sim`.
