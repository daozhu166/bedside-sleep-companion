# 床头睡眠伴侣

V0.9 是夜醒复睡、小息、梦记和呼吸记录的互动原型。使用 Node.js 24，无需安装 npm 依赖。

[打开 GitHub Pages 在线演示](https://daozhu166.github.io/bedside-sleep-companion/)。四个页面可直接操作。在线版的呼吸片段为演示样例，晨报根据当前样例整理，梦记创作使用本地模板。录音和文字保存在当前浏览器。

## 本地预览和测试

```sh
node server.mjs
node --test
```

在浏览器打开 [本机预览](http://127.0.0.1:4173/)。夜间呼吸片段是演示数据。测试使用本机 HTTP 服务及模拟模型响应，无需模型密钥。可选模型配置和真机联调范围见[开发说明](./开发说明.md)。

## 在 GitHub 上继续开发

从 `main` 创建开发分支，修改后打开 Pull Request。GitHub Actions 会在每次推送和 Pull Request 上运行 `node --test`。在仓库的 **Actions → Test** 查看结果，也可以在该页手动运行工作流。

`main` 测试通过后，工作流会构建并发布在线演示，再检查上线的页面和资源。

功能的设计依据见 [V0.9 四项功能调研与设计](./V0.9_四项功能调研与设计.md)。
