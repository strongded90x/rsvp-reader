# Помощники для управления телефоном по adb (Git Bash на Windows).
# Подключение: . scripts/phone.sh
#   shot NAME        — скриншот в $SHOTS/NAME.png и уменьшенная копия NAME_s.png (нужен Python + Pillow)
#   tapt "Текст"     — тап по элементу с таким текстом (через uiautomator)
#   uitext           — все тексты на текущем экране
ADB="${ADB:-$LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe}"
SHOTS="${SHOTS:-${TMP:-/tmp}/rsvp-phone}"
mkdir -p "$SHOTS"

shot() {
  "$ADB" exec-out screencap -p > "$SHOTS/$1.png"
  python -c "
from PIL import Image; i=Image.open(r'$(cygpath -w "$SHOTS/$1.png")'); i.resize((360,780)).save(r'$(cygpath -w "$SHOTS/$1_s.png")')"
}

uidump() {
  MSYS_NO_PATHCONV=1 "$ADB" shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  MSYS_NO_PATHCONV=1 "$ADB" shell cat /sdcard/ui.xml
}

uitext() {
  uidump | grep -oE 'text="[^"]+"' | sed 's/text=//' | tr '\n' ' '
  echo
}

tapt() {
  local b x
  b=$(uidump | grep -oE "text=\"$1\"[^>]*bounds=\"\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]\"" | head -1 | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]')
  [ -z "$b" ] && { echo "tapt: «$1» не найдено"; return 1; }
  x=$(echo "$b" | sed -E 's/\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]/\1 \2 \3 \4/' | awk '{print int(($1+$3)/2)" "int(($2+$4)/2)}')
  "$ADB" shell input tap $x
}
