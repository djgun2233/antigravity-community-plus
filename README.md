# 反重力社区版增强与恢复

**给 Windows 版 Antigravity 加上简体中文界面、可点开的额度与上下文看板，以及更好用的会话工具。**

本项目基于 Antigravity Community Kit 3.1.0，把受 Agy Powertools 启发的阶段汇报、会话导出和命令搜索整合进同一个控制中心。反重力本体更新后，可用桌面恢复工具重新接入这套增强功能。

[下载增强包源码](https://github.com/djgun2233/antigravity-community-recovery/archive/refs/heads/main.zip) · [查看安装步骤](#安装增强版) · [查看兼容性](#兼容性与数据范围)

## Gemini Pulse · 额度与上下文一眼看清

![Gemini Pulse 演示。左边是上下文占用、模型配额和最近推理步骤，右边是最近七日用量。](docs/images/gemini-pulse.png)

*实际看板界面，使用示例会话和示例数据。*

点输入框底栏上的**上下文圆环**，打开右侧看板。可以查看：

- **上下文占用**：已用量、剩余比例、缓存输入与新增输入，支持在自动压缩参考线和模型物理窗口之间切换。
- **模型配额表**：按模型配额池查看 5 小时和每周剩余、预计重置时间。积累足够采样后，可估算额度能否撑到重置。
- **当前会话统计**：生成速率、缓存命中率、Token 累计量及近期推理步骤。支持跟随当前对话，也可固定要观察的会话。
- **近 7 日趋势**：按天查看缓存、输入和输出用量，以及各模型的消耗占比。

## 简体中文界面与会话工具

![社区版中文控制中心，展示简体汉化、阶段汇报开关、Markdown 导出和命令搜索。](docs/images/control-center.png)

*社区版控制中心预览，开关状态用于演示。*

| 功能 | 使用方式 |
| --- | --- |
| **简体中文界面** | 在「控制中心 → 功能模块 → 全量简体汉化」开关。汉化菜单、设置和常用界面文字，聊天正文保持原文。 |
| **主题与桌宠** | 继承 Community Kit 的亮暗主题、输入框流光、桌宠及停靠设置。在「外观与主题」或「功能模块」调整。 |
| **模型选择与划词批注** | 按类别选择模型和思考档位。选中聊天片段后，可把多段引用和备注一起带入下一轮。 |
| **阶段汇报与折叠** | 在「功能模块 → 阶段汇报」开启。下一轮多步任务中，Agent 可在当前聊天发进展。任务结束后，可识别的阶段消息可折叠回看。 |
| **导出 Markdown** | 在「功能模块 → 会话工具」导出当前聊天，也可从受支持的会话右键菜单进入。保存本机记录中的提问和回复。 |
| **终端命令搜索** | 在「会话工具 → 搜索命令」输入 `ffprobe` 等关键词，查看最近最多 30 个本机会话里命中的命令片段和轮次。 |

## 安装增强版

需要 Windows、Python 3.10+、默认用户安装路径下的 Antigravity，以及一套能正常运行的 Community Kit 3.1.0。**Powertools 无需另装。**

1. 安装 [Antigravity Community Kit v3.1.0](https://github.com/yuhaojie217/antigravity-community-kit/releases/tag/v3.1.0)。
2. [下载本项目源码](https://github.com/djgun2233/antigravity-community-recovery/archive/refs/heads/main.zip)并解压。完全退出反重力，包括右下角托盘进程。
3. 在解压目录打开 PowerShell，先检查兼容性，再安装：

   ```powershell
   python .\install_fusion.py --check
   python .\install_fusion.py
   ```

4. 用原来的方式打开反重力。通过社区版控制中心启用功能，通过输入框右下角的圆环打开额度看板。

安装器只替换清单中的增强文件，保留已有社区设置和本机访问密钥，并在本机留下回退备份。若检查提示文件版本不匹配，请先确认基础套件版本。同名文件已有其他修改时，需要手动合并。

## 反重力更新后怎么恢复

![桌面恢复工具窗口。可以恢复社区版、打开反重力、重新检查或查看详情。](docs/images/desktop-recovery.png)

在源码目录右键点击 `Install.ps1`，选择 **使用 PowerShell 运行**，桌面会出现 **「反重力社区版恢复」**。本体更新后，如果社区功能消失：

1. 完全退出反重力。
2. 打开桌面恢复工具，点 **恢复社区版**。
3. 看到「社区版已接入」后，点 **打开反重力**。这个按钮沿用原桌面的 `Antigravity.lnk`。

若提示「此版本需要适配」，说明当前版本可能改变了内部结构。可以使用 **查看详情 → 复制脱敏摘要** 分享版本、状态和退出代码。社区套件本身升级时，增强文件仍需要按新版本合并。

开发者可用 Windows PowerShell 5.1 单独构建恢复工具：

```powershell
.\Install.ps1 -BuildDirectory .\out
```

运行 `out\CommunityRecovery.exe` 时，同目录需要保留 `CommunityRecovery.ps1`。

## 兼容性与数据范围

- **实测组合**：Antigravity 2.38.0 + Community Kit 3.1.0。反重力更新后的兼容性取决于宿主结构及本机恢复脚本。
- **额度显示**：配额项和重置时间以宿主返回的数据为准，续航是基于样本的估计。
- **会话显示**：阶段汇报依赖模型遵循规则，Markdown 和命令搜索以本机可读的会话记录为准。
- **数据保护**：额度、导出和命令搜索接口保留本机访问保护。演示图使用合成数据及独立渲染环境，未使用真实账号或聊天记录。

## 致谢

基于 [Antigravity Community Kit](https://github.com/yuhaojie217/antigravity-community-kit) 3.1.0。阶段汇报、Markdown 导出和终端命令搜索的整合思路参考 [Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools)。详见 [开源许可与署名](NOTICES.md)。
