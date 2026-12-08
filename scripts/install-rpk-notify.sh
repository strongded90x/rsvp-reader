#!/usr/bin/env bash
# Установка .rpk на Xiaomi Smart Band 10 через Notify for Xiaomi (com.mc.xiaomi1).
# Mi Fitness (com.xiaomi.wearable) держит браслет, поэтому на время установки он ОТКЛЮЧАЕТСЯ
# (force-stop не помогает — система сразу поднимает его снова), а потом возвращается как было.
# Использование: scripts/install-rpk-notify.sh band/dist/com.umidjon.rsvpreader.debug.X.Y.Z.rpk
# Перед первым запуском у Notify должен быть актуальный ключ браслета (см. CLAUDE.md → «Браслет»).
set -u
cd "$(dirname "$0")/.."
. scripts/phone.sh
RPK="$1"
NAME="RSVP-band-$(basename "$RPK" .rpk | sed 's/.*debug\.//').rpk"
WEAR=com.xiaomi.wearable
LISTENER=$WEAR/com.xiaomi.wearable.home.devices.ble.sync.NotifySyncService

restore() {
  "$ADB" shell am force-stop com.mc.xiaomi1
  "$ADB" shell pm enable $WEAR >/dev/null
  sleep 1
  MSYS_NO_PATHCONV=1 "$ADB" shell cmd notification allow_listener $LISTENER
  "$ADB" shell monkey -p $WEAR -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
  echo "Mi Fitness возвращён: listener=$("$ADB" shell settings get secure enabled_notification_listeners | tr ':' '\n' | grep -c wearable)" \
       "привязок=$("$ADB" shell dumpsys companiondevice | grep -c "mPackageName='$WEAR', mDeviceMacAddress=")"
}
trap restore EXIT

MSYS_NO_PATHCONV=1 "$ADB" push "$(cygpath -w "$RPK")" "/sdcard/Download/$NAME" | tail -1
"$ADB" shell pm disable-user --user 0 $WEAR >/dev/null
"$ADB" shell monkey -p com.mc.xiaomi1 -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 12
# Notify может открыться сразу на экране прошлой установки: там висит СТАРОЕ «Обновление завершено»,
# и скрипт принимал его за успех. Сначала выходим оттуда назад, в главное меню.
uidump | grep -q 'Идентификатор браслета' && { "$ADB" shell input keyevent KEYCODE_BACK; sleep 2; }
"$ADB" shell input tap 970 2140; sleep 2   # вкладка «Устройство» (экран 1080×2340)
for i in 1 2 3; do uidump | grep -q 'text="Стороннее приложение"' && break; "$ADB" shell input swipe 540 1700 540 700 300; sleep 1; done
tapt "Стороннее приложение" || { echo "ОТМЕНА: не открылся экран «Стороннее приложение»"; exit 1; }
sleep 8
"$ADB" shell input tap 963 2097; sleep 3   # кнопка загрузки файла
uidump | grep -q "text=\"$NAME\"" || { tapt "Download"; sleep 2; }
# В папке Download файлы RSVP-band-* стоят ниже русских названий — листаем подольше
for i in 1 2 3 4 5 6 7 8; do uidump | grep -q "text=\"$NAME\"" && break; "$ADB" shell input swipe 540 1800 540 600 300; sleep 1.5; done
tapt "$NAME" || { echo "ОТМЕНА: файл $NAME не найден в окне выбора"; exit 1; }
sleep 4
uitext | grep -q "Действительный файл приложения" || { echo "ОТМЕНА: Notify не подтвердил файл"; exit 1; }
tapt "Установить"
for i in $(seq 1 12); do
  sleep 4
  R=$(uidump | grep -oE 'text="(Обновление завершено|[^"]*не удалось[^"]*|[^"]*нет связи[^"]*)"' | head -1)
  [ -n "$R" ] && break
done
echo "Результат: ${R:-нет ответа}"
