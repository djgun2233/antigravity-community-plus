# 反重力社区版增强与恢复

一个面向 Windows 的社区二创。以 Antigravity Community Kit 3.1.0 为基础，把 Powertools 里实用的会话增强思路接入社区版控制中心，并提供更新后使用的桌面恢复工具。

| 功能 | 入口 |
| --- | --- |
| 阶段汇报 | 控制中心 → 功能模块 → 阶段汇报。开启后从下一轮任务生效，受当前模型是否按规则汇报影响。可识别的阶段消息会在任务结束后折叠。 |
| 导出 Markdown | 控制中心 → 功能模块 → 会话工具；可识别的原生会话右键菜单也会显示入口。导出本机保存的提问和回答文本。 |
| 搜索终端命令 | 控制中心 → 功能模块 → 会话工具。搜索最多 30 个最近的本机会话，结果显示会话、轮次和命令片段。 |
| 桌面恢复 | 反重力更新后重新接入已装好的社区版，支持查看状态和复制脱敏摘要。 |

## 安装增强版

1. 安装 [Antigravity Community Kit v3.1.0](https://github.com/yuhaojie217/antigravity-community-kit/releases/tag/v3.1.0)。需要 Windows、Python 3.10+，以及能运行 Community Kit 的现有环境。Powertools 不需要另行安装。
2. 下载本仓库源码，解压后在 **Windows PowerShell** 进入解压目录。完全退出反重力，包括托盘里的进程。
3. 运行以下命令：

   ```powershell
   python .\install_fusion.py --check
   python .\install_fusion.py
   ```

4. 用原有方式打开反重力，进入社区版控制中心。阶段汇报可按需开启。

安装器只处理清单里的增强文件，会保留已有的社区设置和本机访问密钥，并在电脑上留下回退备份。若提示文件版本不匹配，先确认基础社区版确实是 3.1.0；已有其他本地修改的同名文件需手动合并。当前实测组合为 Antigravity 2.38.0 + Community Kit 3.1.0。使用官方 Antigravity 的默认用户安装目录。

## 安装桌面恢复工具

右键点击 `Install.ps1`，选择「使用 PowerShell 运行」。安装完成后桌面会出现「反重力社区版恢复」。

反重力本体更新后，如果社区界面消失，先彻底退出反重力，再点击小工具中的「恢复社区版」。成功后可点击「打开反重力」，沿用原桌面的 `Antigravity.lnk`。如果提示「此版本需要适配」，可用「复制脱敏摘要」分享版本、状态与退出代码。

单独构建恢复工具可用 Windows PowerShell 5.1 运行：

```powershell
.\Install.ps1 -BuildDirectory .\out
```

从 `out\CommunityRecovery.exe` 启动时，同目录要保留 `CommunityRecovery.ps1`。

## 隐私与兼容性

会话导出、命令搜索和阶段汇报设置在本机执行。配额、会话导出及命令接口继续使用本机访问保护。仓库提供增强文件和恢复工具源码，个人诊断、会话记录、访问密钥或已编译程序不随源码发布。原版社区套件的一键升级可能覆盖增强文件，跨社区版升级需要重新适配。

上游项目和许可见 [NOTICES.md](NOTICES.md)。本项目与 Google、Community Kit 或 Powertools 官方发行方无隶属关系。
