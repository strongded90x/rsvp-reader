/**
 * Подписывает release-сборку постоянным ключом из keystore/ (папка не в git).
 * Один и тот же ключ = обновления ставятся поверх, книги и прогресс сохраняются.
 * Если ключа нет (например, сборка в облаке EAS), ничего не меняем.
 */
const { withAppBuildGradle } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    const propsPath = path.join(cfg.modRequest.projectRoot, 'keystore', 'keystore.properties');
    if (!fs.existsSync(propsPath)) return cfg;
    let gradle = cfg.modResults.contents;
    if (gradle.includes('rsvpRelease')) return cfg;

    const keystoreDir = path.join(cfg.modRequest.projectRoot, 'keystore').replace(/\\/g, '/');
    const block = `
        rsvpRelease {
            def props = new Properties()
            file("${keystoreDir}/keystore.properties").withInputStream { props.load(it) }
            storeFile file("${keystoreDir}/" + props['storeFile'])
            storePassword props['storePassword']
            keyAlias props['keyAlias']
            keyPassword props['keyPassword']
        }`;
    gradle = gradle.replace(/signingConfigs\s*\{/, (m) => `${m}${block}`);
    // В блоке release заменяем подпись debug на нашу
    gradle = gradle.replace(
      /(release\s*\{[^{}]*?)signingConfig\s+signingConfigs\.debug/,
      '$1signingConfig signingConfigs.rsvpRelease'
    );
    cfg.modResults.contents = gradle;
    return cfg;
  });
};
