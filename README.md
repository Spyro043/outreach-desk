# Outreach Desk MVP

这是一个合规 B2B 开发信工作台。当前版本已经改成可桌面化的结构，可以在程序内配置邮箱验证 API 和 AI 邮件生成 API。

## 启动方式

### 桌面程序方式

安装依赖后运行：

```powershell
npm run desktop
```

打开程序后进入 `设置`，填写：

- MailboxValidator API Key
- 邮件生成服务：ChatGPT/OpenAI、豆包、Kimi 或自定义
- Base URL
- 模型名
- AI API Key

配置会保存在本机程序数据目录，不需要手动编辑代码。

### 本地服务器方式

也可以继续用本地服务器：

```powershell
.\start-server.ps1
```

然后打开：

```text
http://localhost:5173
```

### 环境变量方式

如果你不想在界面里配置，也可以复制 `.env.example` 为 `.env`，填写：

```env
MAILBOXVALIDATOR_API_KEY=你的 MailboxValidator API Key
OPENAI_API_KEY=你的 OpenAI API Key
OPENAI_MODEL=gpt-4.1-mini
PORT=5173
```

界面保存的设置优先用于程序运行。

## 打包 EXE

安装依赖后运行：

```powershell
npm run build:win
```

生成文件会在 `dist/` 目录里，例如 `Outreach-Desk-0.1.0.exe`。

如果需要安装包版本：

```powershell
npm run build:win-installer
```

API Key 只保存在本机配置文件，不写到浏览器页面或前端 JS 里。

## 当前能力

- 从公司名/官网生成公开搜索入口
- 根据姓名和域名生成常见邮箱格式候选
- 确认公开来源后加入线索池
- 批量邮箱本地预检查
- MailboxValidator API 邮箱验证
- 验证结果写回线索备注
- 导出可发送名单
- OpenAI 自动生成开发信
- 手动新增客户线索
- 导入 CSV 线索
- 本地保存线索数据
- 按状态管理跟进阶段
- 基于客户信息生成开发信草稿
- 导出 CSV
- 发送前合规检查清单

## 怎么从公司找到联系人

1. 打开 `找联系人`。
2. 输入公司名、官网、目标职位和业务关键词。
3. 点击生成寻找方案。
4. 逐个打开系统生成的公开搜索入口，例如官网 contact、about、team 页面，或 Google 的公司+职位搜索。
5. 如果找到联系人姓名但没有邮箱，填写姓名和域名，生成常见邮箱格式。
6. 也可以点击 `打开 Mailmeteor 查询`，系统会按 `name` 和 `domain` 自动打开 Mailmeteor Email Finder。
7. 点击 `复制所有邮箱` 可以把候选邮箱复制到剪贴板。
8. 点击 `导入到验证页` 会把候选邮箱放进验证页的手动邮箱列表。
9. 点击 `验证所有候选邮箱`，先筛掉明显错误或高风险邮箱。
10. 候选邮箱旁边的 `外部验证` 会打开 Mailmeteor Email Verifier 页面。
11. 选择通过验证的候选邮箱，系统会填入“确认后加入线索”表单。
12. 用邮箱验证 API 做最终确认后，再加入线索池。
13. 保留来源说明，方便后续判断是否合规、是否可联系。

这一步的目标不是偷偷抓取私人资料，而是把公开、授权或合规供应商提供的信息整理成可跟进的销售线索。

## 怎么使用邮箱验证

打开 `验证` 页面后有两种方式：

1. 选择 `线索池邮箱`，系统会读取当前线索池里所有邮箱。
2. 选择 `手动粘贴`，把邮箱列表贴进去，每行一个或用逗号分隔。

点击 `开始验证` 后，当前版本会先做本地预检查：

- 邮箱格式是否正确
- 是否明显是一次性邮箱
- 是否是免费邮箱
- 是否是 info、sales、contact 这类角色邮箱
- 是否存在明显域名异常

结果分为：

- `可发送`：格式正常，但仍建议接 API 做最终验证。
- `需复核`：可能能用，但建议人工确认或 API 验证。
- `无效`：不建议发送。

点击 `写回线索状态` 会把验证结果写入线索备注。点击 `导出可发送` 会导出通过预检查的线索。

注意：浏览器本地无法可靠检查 MX、SMTP、收件箱是否存在。当前版本已经通过后端接入 MailboxValidator；如果没有配置 API Key，会退回本地预检查。

## ChatGPT/OpenAI 开发信生成

邮件页的 `生成邮件草稿` 已经改为调用本地后端 `/api/generate-email`，再由后端调用你在 `设置` 里选择的 AI 服务。

如果生成失败，通常是：

- 没有在 `设置` 里填写 AI API Key
- Base URL 或模型名不正确
- 当前模型没有权限
- 本地服务器没有运行

## Mailmeteor 集成方式

当前版本采用深链集成：

- Email Finder：`https://mailmeteor.com/tools/email-finder?name=姓名&domain=域名`
- Email Verifier：`https://mailmeteor.com/tools/email-verifier?email=邮箱`

这样可以直接跳到 Mailmeteor 的查询页面，避免重复输入。

如果要把 Mailmeteor 的结果自动显示在本工具里，需要 Mailmeteor 提供官方 API。不要直接抓取网页结果，因为页面结构会变、可能受登录/验证码限制，也可能违反对方服务条款。

## CSV 字段

支持英文或中文表头：

- `company` / `公司`
- `website` / `网站`
- `name` / `联系人`
- `title` / `职位`
- `email` / `邮箱`
- `region` / `国家` / `国家/地区`
- `source` / `来源`
- `status` / `状态`
- `notes` / `备注` / `业务备注`

## 后续落地路线

1. 接搜索 API 或合规数据供应商 API，减少人工打开页面的动作。
2. 接 PostgreSQL，把浏览器本地数据换成团队共享数据。
3. 接 OpenAI API，把本地模板升级为真正的个性化邮件生成。
4. 接邮箱验证服务，降低退信率，并把 API 结果写回验证页。
5. 接 SendGrid、Mailgun 或 Amazon SES，记录发送和回复。
6. 加退订列表、黑名单、发送限速、SPF/DKIM/DMARC 检查。

## 合规边界

这个项目建议只处理公开、授权或合规供应商提供的 B2B 线索。不要绕过平台限制抓取私人资料，不要隐藏退订入口，不要用误导性标题或伪造身份发送邮件。
