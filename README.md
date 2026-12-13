# 床头睡眠伴侣

**Android 个人测试版** 支持手机分段录音、离线声音分类、原声回放、个人症状反馈、复睡、小憩和梦记。 [下载 APK](https://github.com/daozhu166/bedside-sleep-companion/releases/latest/download/Bedside-Companion.apk) · [安装与试用说明](android/INSTALL.md)

安卓构建使用 JDK 17、Android SDK 35 与 Gradle 8.9。进入 android 目录，执行 `bash prepare.sh` 下载并校验 YAMNet 模型，再执行 `gradle testDebugUnitTest assembleDebug`。开发构建与发布构建签名不同，请使用独立测试设备。

床头睡眠伴侣包含夜醒复睡、小息、梦记和呼吸记录。呼吸与助眠系统提供可操作的工程演示。使用 Node.js 24，无需安装 npm 依赖。

[打开 GitHub Pages 在线演示](https://daozhu166.github.io/bedside-sleep-companion/)。四个页面可直接操作。在线版的呼吸片段为演示样例，晨报根据当前样例整理，梦记创作使用本地模板。录音和文字保存在当前浏览器。

[打开呼吸与助眠系统演示](https://daozhu166.github.io/bedside-sleep-companion/systems.html)。在线版直接在浏览器运行相同的规则，使用预置标注和症状选项。

## 本地预览和测试

```sh
node server.mjs
node --test
```

在浏览器打开 [本机预览](http://127.0.0.1:4173/)。夜间呼吸片段是演示数据。测试使用本机 HTTP 服务及模拟模型响应，无需模型密钥。可选模型配置和真机联调范围见[开发说明](./开发说明.md)。

## 在 GitHub 上继续开发

从 `main` 创建开发分支，修改后打开 Pull Request。GitHub Actions 会在每次推送和 Pull Request 上运行 `node --test`。在仓库的 **Actions → Test** 查看结果，也可以在该页手动运行工作流。

每次修改完成后更新 `package.json` 中的版本号。推送到 `main` 后，工作流会测试、部署、核对上线提交，再创建对应的 GitHub Release。 [版本记录](https://github.com/daozhu166/bedside-sleep-companion/releases)

功能的设计依据见 [V0.9 四项功能调研与设计](./V0.9_四项功能调研与设计.md)。
