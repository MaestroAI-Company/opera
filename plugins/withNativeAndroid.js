const { withAndroidManifest, withMainApplication, withDangerousMod, withAppBuildGradle, withProjectBuildGradle, withGradleProperties, AndroidConfig } = require('@expo/config-plugins');
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');

const TEMPLATES_DIR = path.resolve(__dirname, '..', 'native', 'android');
const HUB_REPO_DIR = path.resolve(process.env.SAMPLER_HUB_DIR ?? path.join(__dirname, '..', '..', 'Sampler-Hub'));
//pinned release or local source build
const HAS_HUB_CLIENT = (() => {
  if (fs.existsSync(path.resolve(__dirname, '..', 'sampler-hub-client.json'))) return true;
  const hasRepo = fs.existsSync(path.join(HUB_REPO_DIR, 'Cargo.toml'));
  const hasCargoNdk = hasRepo && spawnSync('cargo', ['ndk', '--version'], { stdio: 'ignore' }).status === 0;
  if (!hasCargoNdk) {
    console.warn(`sampler hub disabled: no pinned release and no buildable Sampler-Hub repo at ${HUB_REPO_DIR}`);
  }
  return hasCargoNdk;
})();

function copyTemplate(relativeSrc, destPath, packageName) {
  const src = path.join(TEMPLATES_DIR, relativeSrc);
  let content = fs.readFileSync(src, 'utf-8');
  content = content.replace(/__PACKAGE_NAME__/g, packageName);
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.writeFileSync(destPath, content, 'utf-8');
}

function withNativeAndroid(config) {
  // 1. modify manifest
  config = withAndroidManifest(config, (config) => {
    const manifestDoc = config.modResults;
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifestDoc);
    application.service = application.service || [];
    application.activity = application.activity || [];

    // add/patch voice service
    const existingVoice = application.service.find(s => s.$['android:name'] === '.MaestroVoiceService');
    if (!existingVoice) {
      application.service.push({
        $: {
          'android:name': '.MaestroVoiceService',
          'android:permission': 'android.permission.BIND_VOICE_INTERACTION',
          'android:exported': 'true',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.service.voice.VoiceInteractionService' } }]
        }],
        'meta-data': [{
          $: { 'android:name': 'android.voice_interaction', 'android:resource': '@xml/voice_interaction' }
        }]
      });
    }

    // add/patch session service
    const existingSession = application.service.find(s => s.$['android:name'] === '.MaestroSessionService');
    if (!existingSession) {
      application.service.push({
        $: {
          'android:name': '.MaestroSessionService',
          'android:permission': 'android.permission.BIND_VOICE_INTERACTION',
          'android:exported': 'true',
        },
        'intent-filter': [{
          action: [
            { $: { 'android:name': 'android.service.voice.VoiceInteractionSessionService' } },
            { $: { 'android:name': 'android.service.voice.VoiceInteractionService' } }
          ]
        }]
      });
    } else {
      delete existingSession.$['android:process'];
    }

    //android 14+ stops services without dataSync
    //gigabyte downloads need the dataSync type
    const notifeeFgs = application.service.find(s => s.$['android:name'] === 'app.notifee.core.ForegroundService');
    if (notifeeFgs) {
      notifeeFgs.$['android:foregroundServiceType'] = 'dataSync';
      notifeeFgs.$['tools:replace'] = 'android:foregroundServiceType';
    } else {
      application.service.push({
        $: {
          'android:name': 'app.notifee.core.ForegroundService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'dataSync',
          'tools:replace': 'android:foregroundServiceType',
        },
      });
    }

    // add recognition service
    if (!application.service.some(s => s.$['android:name'] === '.MaestroRecognitionService')) {
      application.service.push({
        $: {
          'android:name': '.MaestroRecognitionService',
          'android:permission': 'android.permission.BIND_RECOGNITION_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.speech.RecognitionService' } }]
        }],
        'meta-data': [{
          $: { 'android:name': 'android.speech', 'android:resource': '@xml/recognition_service' }
        }]
      });
    }

    // add overlay activity
    if (!application.activity.some(a => a.$['android:name'] === '.OverlayActivity')) {
      application.activity.push({
        $: {
          'android:name': '.OverlayActivity',
          'android:configChanges': 'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode',
          'android:launchMode': 'singleInstance',
          'android:taskAffinity': '',
          'android:excludeFromRecents': 'true',
          'android:theme': '@style/Theme.OverlayTranslucent',
          'android:exported': 'true',
          'android:screenOrientation': 'portrait',
          'android:windowSoftInputMode': 'adjustNothing',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.VOICE_ASSIST' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }]
          },
          {
            action: [{ $: { 'android:name': 'android.intent.action.ASSIST' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }]
          }
        ]
      });
    }

    //ongoing call notification of live mode
    if (!application.service.some(s => s.$['android:name'] === '.LiveCallService')) {
      application.service.push({
        $: {
          'android:name': '.LiveCallService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'microphone',
        },
      });
    }

    //offer opera as a system screensaver
    if (!application.service.some(s => s.$['android:name'] === '.OperaDreamService')) {
      application.service.push({
        $: {
          'android:name': '.OperaDreamService',
          'android:permission': 'android.permission.BIND_DREAM_SERVICE',
          'android:exported': 'true',
          'android:description': '@string/dream_description',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.service.dreams.DreamService' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }]
        }],
        //preview shown in the system picker
        'meta-data': [{
          $: { 'android:name': 'android.service.dream', 'android:resource': '@xml/dream_info' }
        }]
      });
    }

    //expo-sensors pedometer permission unused by app
    manifestDoc.manifest['uses-permission'] = (manifestDoc.manifest['uses-permission'] || []).filter(
      (p) => p.$['android:name'] !== 'android.permission.ACTIVITY_RECOGNITION'
    );
    //merger re-adds library permissions unless forced off
    manifestDoc.manifest['uses-permission'].push({
      $: { 'android:name': 'android.permission.ACTIVITY_RECOGNITION', 'tools:node': 'remove' },
    });

    //play filters on implied features
    manifestDoc.manifest['uses-feature'] = manifestDoc.manifest['uses-feature'] || [];
    for (const feature of ['android.hardware.screen.portrait', 'android.hardware.wifi', 'android.hardware.camera', 'android.hardware.camera.autofocus', 'android.hardware.microphone', 'android.hardware.type.pc']) {
      if (!manifestDoc.manifest['uses-feature'].some(f => f.$['android:name'] === feature)) {
        manifestDoc.manifest['uses-feature'].push({ $: { 'android:name': feature, 'android:required': 'false' } });
      }
    }

    //expose app settings to the system
    if (!application.activity.some(a => a.$['android:name'] === '.SettingsActivity')) {
      application.activity.push({
        $: {
          'android:name': '.SettingsActivity',
          'android:exported': 'true',
          'android:theme': '@style/Theme.OverlayTranslucent',
          'android:excludeFromRecents': 'true',
        },
        'intent-filter': [{
          action: [{ $: { 'android:name': 'android.intent.action.APPLICATION_PREFERENCES' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }]
        }]
      });
    }

    //preload mlkit models via play services
    application['meta-data'] = application['meta-data'] || [];
    if (!application['meta-data'].some(m => m.$['android:name'] === 'com.google.mlkit.vision.DEPENDENCIES')) {
      application['meta-data'].push({
        $: { 'android:name': 'com.google.mlkit.vision.DEPENDENCIES', 'android:value': 'ocr,barcode,barcode_ui', 'tools:replace': 'android:value' },
      });
    }

    return config;
  });

  // 2. write native files from templates
  config = withDangerousMod(config, [
    'android',
    (config) => {
      const projectRoot = config.modRequest.platformProjectRoot;
      const packageName = config.android?.package || 'com.anonymous.maestroopera';
      const packagePath = packageName.replace(/\./g, '/');

      const xmlDir = path.join(projectRoot, 'app', 'src', 'main', 'res', 'xml');
      const valuesDir = path.join(projectRoot, 'app', 'src', 'main', 'res', 'values');
      const javaDir = path.join(projectRoot, 'app', 'src', 'main', 'java', packagePath);

      // copy XML resources
      copyTemplate('res/xml/voice_interaction.xml', path.join(xmlDir, 'voice_interaction.xml'), packageName);
      copyTemplate('res/xml/recognition_service.xml', path.join(xmlDir, 'recognition_service.xml'), packageName);
      copyTemplate('res/xml/dream_info.xml', path.join(xmlDir, 'dream_info.xml'), packageName);
      copyTemplate('res/values/dream_strings.xml', path.join(valuesDir, 'dream_strings.xml'), packageName);
      for (const lang of ['fr', 'es', 'de', 'it', 'pt', 'tr']) {
        copyTemplate(`res/values-${lang}/dream_strings.xml`, path.join(projectRoot, 'app', 'src', 'main', 'res', `values-${lang}`, 'dream_strings.xml'), packageName);
      }
      //binary file, no package substitution
      const drawableDir = path.join(projectRoot, 'app', 'src', 'main', 'res', 'drawable-nodpi');
      fs.mkdirSync(drawableDir, { recursive: true });
      fs.copyFileSync(path.join(TEMPLATES_DIR, 'res/drawable-nodpi/dream_preview.png'), path.join(drawableDir, 'dream_preview.png'));
      //executorch wakeword models for android
      const wakeWordSrc = path.join(TEMPLATES_DIR, 'assets', 'wakeword');
      const wakeWordDir = path.join(projectRoot, 'app', 'src', 'main', 'assets', 'wakeword');
      fs.mkdirSync(wakeWordDir, { recursive: true });
      for (const file of fs.readdirSync(wakeWordSrc)) {
        fs.copyFileSync(path.join(wakeWordSrc, file), path.join(wakeWordDir, file));
      }

      // copy themes
      const themesPath = path.join(valuesDir, 'themes.xml');
      copyTemplate('res/values/themes.xml', themesPath, packageName);

      // copy Java sources
      copyTemplate('src/MaestroVoiceService.java', path.join(javaDir, 'MaestroVoiceService.java'), packageName);
      copyTemplate('src/MaestroSessionService.java', path.join(javaDir, 'MaestroSessionService.java'), packageName);
      copyTemplate('src/MaestroSession.java', path.join(javaDir, 'MaestroSession.java'), packageName);
      copyTemplate('src/MaestroRecognitionService.java', path.join(javaDir, 'MaestroRecognitionService.java'), packageName);
      copyTemplate('src/OverlayActivity.java', path.join(javaDir, 'OverlayActivity.java'), packageName);
      copyTemplate('src/SettingsActivity.java', path.join(javaDir, 'SettingsActivity.java'), packageName);

      // copy Kotlin sources
      copyTemplate('src/ScreenshotHolder.kt', path.join(javaDir, 'ScreenshotHolder.kt'), packageName);
      copyTemplate('src/ScreenCaptureModule.kt', path.join(javaDir, 'ScreenCaptureModule.kt'), packageName);
      copyTemplate('src/TextSelectionLayer.kt', path.join(javaDir, 'TextSelectionLayer.kt'), packageName);
      copyTemplate('src/TextSelectionView.kt', path.join(javaDir, 'TextSelectionView.kt'), packageName);
      copyTemplate('src/ScreenHaloView.kt', path.join(javaDir, 'ScreenHaloView.kt'), packageName);
      copyTemplate('src/MaestroOverlayPackage.kt', path.join(javaDir, 'MaestroOverlayPackage.kt'), packageName);
      copyTemplate('src/AssistantModule.kt', path.join(javaDir, 'AssistantModule.kt'), packageName);
      copyTemplate('src/PredictiveBackModule.kt', path.join(javaDir, 'PredictiveBackModule.kt'), packageName);
      copyTemplate('src/WindowModeModule.kt', path.join(javaDir, 'WindowModeModule.kt'), packageName);
      copyTemplate('src/DisplayMetricsFix.kt', path.join(javaDir, 'DisplayMetricsFix.kt'), packageName);
      copyTemplate('src/OperaDreamService.kt', path.join(javaDir, 'OperaDreamService.kt'), packageName);
      copyTemplate('src/WakeWordModule.kt', path.join(javaDir, 'WakeWordModule.kt'), packageName);
      copyTemplate('src/WakeWordDetector.kt', path.join(javaDir, 'WakeWordDetector.kt'), packageName);
      copyTemplate('src/LiveCallService.kt', path.join(javaDir, 'LiveCallService.kt'), packageName);
      copyTemplate('src/LiveCallModule.kt', path.join(javaDir, 'LiveCallModule.kt'), packageName);

      // AICore (ML Kit GenAI) modules
      copyTemplate('src/AICorePackage.kt', path.join(javaDir, 'AICorePackage.kt'), packageName);
      copyTemplate('src/AICoreModule.kt', path.join(javaDir, 'AICoreModule.kt'), packageName);

      if (HAS_HUB_CLIENT) {
        copyTemplate('src/SamplerHubPackage.kt', path.join(javaDir, 'SamplerHubPackage.kt'), packageName);
        copyTemplate('src/SamplerHubModule.kt', path.join(javaDir, 'SamplerHubModule.kt'), packageName);
      }
      // useless modules removed

      // patch AndroidManifest: config plugin serializer drops taskAffinity=""
      const manifestPath = path.join(projectRoot, 'app', 'src', 'main', 'AndroidManifest.xml');
      if (fs.existsSync(manifestPath)) {
        let manifest = fs.readFileSync(manifestPath, 'utf-8');
        const overlayName = '.OverlayActivity';
        if (manifest.includes(`android:name="${overlayName}"`) && !manifest.includes('android:taskAffinity')) {
          const tagRegex = new RegExp(`<activity[^>]*android:name="\\${overlayName}"[^>]*>`);
          const tagMatch = manifest.match(tagRegex);
          if (tagMatch && !tagMatch[0].includes('taskAffinity')) {
            const newTag = tagMatch[0].replace('>', ' android:taskAffinity="" android:windowSoftInputMode="adjustNothing">');
            manifest = manifest.replace(tagMatch[0], newTag);
            fs.writeFileSync(manifestPath, manifest, 'utf-8');
          }
        }
      }

      return config;
    }
  ]);

  // 3. register native packages in MainApplication
  config = withMainApplication(config, (config) => {
    const packageName = config.android?.package || 'com.anonymous.maestroopera';
    let { contents } = config.modResults;
    const isKotlin = contents.includes('.packages.apply');

    const packagesToRegister = ['AICorePackage', 'MaestroOverlayPackage'];
    if (HAS_HUB_CLIENT) packagesToRegister.push('SamplerHubPackage');

    for (const pkg of packagesToRegister) {
      const importLine = `import ${packageName}.${pkg}${isKotlin ? '' : ';'}`;
      if (!contents.includes(importLine)) {
        const lastImport = contents.lastIndexOf('import ');
        const endOfLine = contents.indexOf('\n', lastImport);
        contents = contents.slice(0, endOfLine + 1) + importLine + '\n' + contents.slice(endOfLine + 1);
      }
    }

    if (isKotlin) {
      const marker = '// Packages that cannot be autolinked yet can be added manually here, for example:';
      for (const pkg of packagesToRegister) {
        const addLine = `        add(${pkg}())`;
        if (!contents.includes(addLine)) {
          contents = contents.replace(marker, marker + '\n' + addLine);
        }
      }
    } else {
      for (const pkg of packagesToRegister) {
        const addLine = `      packages.add(new ${pkg}());`;
        if (!contents.includes(addLine)) {
          contents = contents.replace('return packages;', addLine + '\n          return packages;');
        }
      }
    }

    //text follows the window display
    if (isKotlin && !contents.includes('DisplayMetricsFix')) {
      contents = contents.replace(/(super\.onCreate\(\)\r?\n)/, '$1    DisplayMetricsFix.install(this)\n');
      contents = contents.replace(
        '  override fun onConfigurationChanged',
        '  override fun getSystemService(name: String): Any? =\n    DisplayMetricsFix.wrap(name, super.getSystemService(name))\n\n  override fun onConfigurationChanged'
      );
    }

    config.modResults.contents = contents;
    return config;
  });

  //4. relax a kotlin 2.3 diagnostic
  config = withProjectBuildGradle(config, (config) => {
    const marker = 'ProhibitIntersectionReifiedTypeParameter';
    if (config.modResults.contents.includes(marker)) return config;
    //litert-lm pins kotlin 2.3, reification errors
    //breaking expo modules on older rules
    config.modResults.contents +=
      '\n\nsubprojects { proj ->\n' +
      '    tasks.withType(org.jetbrains.kotlin.gradle.tasks.KotlinCompile).configureEach {\n' +
      `        compilerOptions.freeCompilerArgs.add("-XXLanguage:-${marker}")\n` +
      '    }\n' +
      '    if (!proj.state.executed && org.apache.tools.ant.taskdefs.condition.Os.isFamily(org.apache.tools.ant.taskdefs.condition.Os.FAMILY_WINDOWS)) {\n' +
      '        proj.afterEvaluate {\n' +
      '            def androidExt = proj.extensions.findByName("android")\n' +
      '            if (androidExt != null && androidExt.hasProperty("externalNativeBuild") && androidExt.externalNativeBuild.cmake.path != null) {\n' +
      '                androidExt.externalNativeBuild.cmake.buildStagingDirectory = file("C:/tmp/cxx/${proj.name}")\n' +
      '                androidExt.defaultConfig.externalNativeBuild.cmake.arguments "-DCMAKE_OBJECT_PATH_MAX=100"\n' +
      '            }\n' +
      '        }\n' +
      '    }\n' +
      '}\n';
    return config;
  });

  //5. add ml kit genai aicore deps
  config = withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;
    //mlkit compiled with newer kotlin, skip version check
    if (!contents.includes('Xskip-metadata-version-check')) {
      const anchor = "    namespace 'ai.maestro.opera'";
      contents = contents.replace(
        anchor,
        anchor + '\n\n' +
        '    //mlkit compiled with newer kotlin, skip version check\n' +
        '    kotlinOptions {\n' +
        '        freeCompilerArgs += "-Xskip-metadata-version-check"\n' +
        '    }\n' +
        '    if (org.apache.tools.ant.taskdefs.condition.Os.isFamily(org.apache.tools.ant.taskdefs.condition.Os.FAMILY_WINDOWS)) {\n' +
        '        externalNativeBuild {\n' +
        '            cmake {\n' +
        '                buildStagingDirectory file("C:/tmp/cxx/app")\n' +
        '            }\n' +
        '        }\n' +
        '        defaultConfig {\n' +
        '            externalNativeBuild {\n' +
        '                cmake {\n' +
        '                    arguments "-DCMAKE_OBJECT_PATH_MAX=100"\n' +
        '                }\n' +
        '            }\n' +
        '        }\n' +
        '    }'
      );
    }
    const mlkit = [
      'com.google.mlkit:genai-prompt:1.0.0-beta5',
      //function declarations for native tool calls
      'com.google.mlkit:genai-schema:1.0.0-alpha2',
      //same genai-common as the prompt api
      'com.google.mlkit:genai-speech-recognition:1.0.0-alpha2',
      //play services models reduce apk size
      'com.google.android.gms:play-services-mlkit-text-recognition:19.0.1',
      'com.google.android.gms:play-services-mlkit-barcode-scanning:18.3.1',
      //needed by the uniffi bindings
      ...(HAS_HUB_CLIENT
        ? ['net.java.dev.jna:jna:5.17.0@aar', 'org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2']
        : []),
    ];
    const missing = mlkit.filter(dep => !contents.includes(dep.split(':').slice(0, 2).join(':')));
    if (missing.length) {
      contents = contents.replace(
        'dependencies {',
        'dependencies {\n' + missing.map(dep => `    implementation("${dep}")`).join('\n')
      );
    }
    const executorchJar = 'react-native-executorch/third-party/android/libs/executorch.jar';
    if (!contents.includes(executorchJar)) {
      contents = contents.replace(
        'dependencies {',
        `dependencies {\n    //executorch java api bundled by rne\n    compileOnly(files("../../node_modules/${executorchJar}"))`
      );
    }
    config.modResults.contents = contents;
    return config;
  });

  //cheap when nothing changed
  config = withAppBuildGradle(config, (config) => {
    if (!config.modResults.contents.includes('downscaleMobileAssets')) {
      config.modResults.contents +=
        '\n//downscale desktop assets for mobile\n' +
        'tasks.configureEach { task ->\n' +
        '    if (task.name == "createBundleReleaseJsAndAssets") {\n' +
        '        task.doLast {\n' +
        '            def resDir = file("${buildDir}/generated/res/createBundleReleaseJsAndAssets")\n' +
        '            if (!resDir.exists()) return\n' +
        '            def maxDim = 1024\n' +
        '            resDir.eachFileRecurse { f ->\n' +
        '                if (!f.name.startsWith("assets_images_") || !f.name.endsWith(".png")) return\n' +
        '                def img = javax.imageio.ImageIO.read(f)\n' +
        '                if (img == null || (img.width <= maxDim && img.height <= maxDim)) return\n' +
        '                def scale = Math.min((double) maxDim / img.width, (double) maxDim / img.height)\n' +
        '                int w = Math.max(1, (int) Math.round(img.width * scale))\n' +
        '                int h = Math.max(1, (int) Math.round(img.height * scale))\n' +
        '                int type = img.colorModel.hasAlpha() ? java.awt.image.BufferedImage.TYPE_INT_ARGB : java.awt.image.BufferedImage.TYPE_INT_RGB\n' +
        '                def out = new java.awt.image.BufferedImage(w, h, type)\n' +
        '                def g = out.createGraphics()\n' +
        '                g.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION, java.awt.RenderingHints.VALUE_INTERPOLATION_BICUBIC)\n' +
        '                g.drawImage(img, 0, 0, w, h, null)\n' +
        '                g.dispose()\n' +
        '                javax.imageio.ImageIO.write(out, "png", f)\n' +
        '            }\n' +
        '        }\n' +
        '    }\n' +
        '}\n';
    }
    if (!HAS_HUB_CLIENT || config.modResults.contents.includes('buildHubClient')) return config;
    config.modResults.contents +=
      '\n\ndef buildHubClient = tasks.register("buildHubClient", Exec) {\n' +
      '    workingDir rootProject.projectDir.parentFile\n' +
      '    commandLine "node", "scripts/build-hub-client.mjs"\n' +
      '    //same ndk as the app\n' +
      '    environment "ANDROID_NDK_HOME", android.ndkDirectory.absolutePath\n' +
      '}\n' +
      'preBuild.dependsOn(buildHubClient)\n';
    return config;
  });

  //sign with upload keystore in ci else debug
  config = withAppBuildGradle(config, (config) => {
    let contents = config.modResults.contents;
    if (contents.includes('UPLOAD_STORE_FILE')) return config;

    contents = contents.replace(
      "    signingConfigs {\n        debug {\n            storeFile file('debug.keystore')\n            storePassword 'android'\n            keyAlias 'androiddebugkey'\n            keyPassword 'android'\n        }\n    }",
      "    signingConfigs {\n        debug {\n            storeFile file('debug.keystore')\n            storePassword 'android'\n            keyAlias 'androiddebugkey'\n            keyPassword 'android'\n        }\n        release {\n            def uploadStoreFile = System.getenv('UPLOAD_STORE_FILE')\n            if (uploadStoreFile) {\n                storeFile file(uploadStoreFile)\n                storePassword System.getenv('UPLOAD_STORE_PASSWORD')\n                keyAlias System.getenv('UPLOAD_KEY_ALIAS')\n                keyPassword System.getenv('UPLOAD_KEY_PASSWORD')\n            }\n        }\n    }"
    );
    contents = contents.replace(
      "        release {\n            // Caution! In production, you need to generate your own keystore file.\n            // see https://reactnative.dev/docs/signed-apk-android.\n            signingConfig signingConfigs.debug",
      "        release {\n            // Caution! In production, you need to generate your own keystore file.\n            // see https://reactnative.dev/docs/signed-apk-android.\n            //debug key without an upload keystore\n            signingConfig System.getenv('UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug"
    );
    config.modResults.contents = contents;
    return config;
  });

  //default gradle heap starves r8
  config = withGradleProperties(config, (config) => {
    const value = '-Xmx4096m -XX:MaxMetaspaceSize=1024m';
    const jvmargs = config.modResults.find((p) => p.key === 'org.gradle.jvmargs');
    if (jvmargs) jvmargs.value = value;
    else config.modResults.push({ type: 'property', key: 'org.gradle.jvmargs', value });
    //both onnx runtimes ship this lib
    const pickFirsts = 'android.packagingOptions.pickFirsts';
    if (!config.modResults.some((p) => p.key === pickFirsts)) {
      config.modResults.push({ type: 'property', key: pickFirsts, value: '**/libonnxruntime.so' });
    }
    return config;
  });

  return config;
}

module.exports = withNativeAndroid;
