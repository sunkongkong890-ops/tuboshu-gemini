# 置业决策报告 V7 开发区

仅含微信小程序报告分包与 Node 测试。请先读 [任务说明](docs/GEMINI.md)。请勿提交客户资料。

匿名下载源码后若没有 .git，先在解压目录执行以下命令建立本地基线。

```sh
git init -q
git add .
git -c user.name=Offline -c user.email=offline@example.invalid commit -qm baseline
```

在本地新建分支并实施任务。无需推送。完成后运行以下命令，回传补丁与测试结果。

```sh
git add -- miniprogram/reports scripts
git diff --cached --check
git diff --cached --binary HEAD > ../report-v7.patch
```

若已有本地提交，请用 git diff --binary 基线提交号 HEAD 导出完整补丁。
