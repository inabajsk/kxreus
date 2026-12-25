#!/bin/bash
# Build and flash the kxrl2s robot firmware (AtomS3 backpack).
#   ./flash.sh [PORT]            robot   (default /dev/ttyACM0)
#   ./flash.sh bridge [PORT]     PC-side bridge on an AtomS3
#   ./flash.sh echo [PORT]       PC-side bridge on an ATOM Echo/Lite (default /dev/ttyUSB0)
set -e
cd "$(dirname "$0")"
case "$1" in
  bridge) shift; (cd pc_bridge && pio run -e atoms3 -t upload --upload-port "${1:-/dev/ttyACM0}") ;;
  echo)   shift; (cd pc_bridge && pio run -e echo   -t upload --upload-port "${1:-/dev/ttyUSB0}") ;;
  *)      (cd atoms3 && pio run -e m5stack-atoms3 -t upload --upload-port "${1:-/dev/ttyACM0}") ;;
esac
