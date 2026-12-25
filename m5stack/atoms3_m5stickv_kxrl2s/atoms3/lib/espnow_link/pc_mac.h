// Optional fixed PC-side bridge MAC (an old ATOM Echo bridge that knows this
// robot's MAC and never sends PROBE/PAIR). All zero = none: the kxrl2s tree
// pairs with whichever ../../pc_bridge it discovers instead.
#pragma once
#define PC_MAC_BYTES { 0x00, 0x00, 0x00, 0x00, 0x00, 0x00 }
