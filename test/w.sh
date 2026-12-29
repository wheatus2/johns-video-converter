#!/bin/bash
exec env -i HOME=/root PATH=/usr/bin:/bin WINEDEBUG=-all DISPLAY="$DISPLAY" XAUTHORITY="$XAUTHORITY" /usr/bin/wine "$@"
