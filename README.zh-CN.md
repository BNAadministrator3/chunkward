# Chunkward · 找到弄坏 AI 回复的那个字节

[在线实验室](https://bnaadministrator3.github.io/chunkward/) · [下载离线单文件](https://github.com/BNAadministrator3/chunkward/releases/latest/download/chunkward.html) · [English](README.md)

**先试一次：** 打开[第 138 字节的切点](https://bnaadministrator3.github.io/chunkward/#fixture=chat&mode=reset&cut=138)，把 **Reset UTF-8** 切换成 **Keep both**。输入字节没有改变，乱码却恢复成了“月”。点 **Python or Node.js regression test** 就能带走这组测试。

[为什么英文里的弯引号也会乱码？](https://bnaadministrator3.github.io/chunkward/unicode.html) 试试 13 组文本，切换英语标点、阿拉伯语、中文、组合重音和 Emoji。切点数只描述样例，不代表某种语言的出错率。

**文字都收到了，回复就一定完成了吗？** 安装下方可选依赖后，在 `examples/sdk` 中运行 `node verify.mjs --completion`。保持正文和工具参数不变，分别移除 `finish_reason` 和 `[DONE]`，检查客户端是否误报完成。也可直接在自己的测试中使用[无第三方依赖的验证函数](examples/sdk/completion.mjs)。

**框架使用者：** [Vercel AI SDK 与 LangChain.js 离线对照](examples/sdk/README.md)。仅这组可选示例需要 Node.js 22+ 和额外依赖。在 `examples/sdk` 目录运行 `npm install --ignore-scripts --no-audit --no-fund`，再运行 `node verify.mjs --full`。每个客户端检查 418 种文本分块和 534 种并行工具分块，对照调用 ID、参数及完成状态。不调用模型或执行工具，也不代表官方认证。

**给开发者、编程 Agent 和测试工具：** [四组 SSE 测试数据（JSON）](https://bnaadministrator3.github.io/chunkward/fixtures.json) · [纯文本索引](https://bnaadministrator3.github.io/chunkward/llms.txt)。不必克隆仓库或运行项目代码。读取 `cases.chat.packet`，将 `chunksHex` 中的两个十六进制字符串分别还原为字节，依次交给同一个解析器，再与 `expected` 比较。另有 `tools`、`lines`、`responses` 三组样例。用于 CI 时建议固定到已审阅的提交。

同样一条回复，整包读取是 `Meet me at 月台 🚲 at 6.`，拆成两次读取却变成 `Meet me at ���台 🚲 at 6.`。不是模型改了答案，而是客户端把“月”的三个 UTF-8 字节 `E6 9C 88` 拆开后分别解码了。

Chunkward 保留全部字节，只改变每次读取的长度。它能定位第一个出错的切点，也能把这次失败保存成其他语言可重放的 JSON。无需模型、密钥、代理服务器或安装第三方包。

**如果每个切点都通过了呢？** 试试[并行工具参数实验](https://bnaadministrator3.github.io/chunkward/parallel-tools.html)：只把两个片段的返回顺序调换，JSON 依然合法，出发地和目的地却颠倒了。[查看对应的回归测试](examples/tools.test.mjs)。

![字节切点和解析前后的对照](media/lab.png)

## 不用克隆，直接带走一个回归测试

打开切在“月”字中间的 [Python 示例](https://bnaadministrator3.github.io/chunkward/#fixture=chat&mode=reset&cut=138)或 [Node.js 示例](https://bnaadministrator3.github.io/chunkward/#fixture=chat&mode=reset&cut=138&runtime=node)，点页面顶部的 **Python or Node.js regression test**。可以先展开 **Inspect test source** 检查源码，再点 **Save test**。运行 `python test_chat_138.py` 或 `node --test chat_138.test.mjs` 即可，不用安装第三方包。在线版的 **Copy link** 会保留样例、解码方式、切点和运行时，方便同事复现。

下载的测试保留了 138 + 279 字节的读取边界，分别检查整包和分块后的 SSE 数据。自带的正确示例应该通过；把 `parse` 换成你的函数就能测自己的实现。如果返回格式不同，需要一起修改预期结果。也可以试试[两组工具参数交错返回](https://bnaadministrator3.github.io/chunkward/#fixture=tools&mode=frames&cut=145)。

## 看看为什么会失败

在网页上点橙色的小格，或用滑块移动切点。**Reset UTF-8** 每次读取都换解码器，**Reset SSE** 每次读取都丢弃未读完的事件，**Keep both** 保留状态。点 **Next mismatch** 跳转至下一处差异，点 **Replay JSON** 下载这次切分。离线版可直接用浏览器打开。

命令行需要 Node.js 20 或更高版本。在终端逐条运行：

```sh
git clone https://github.com/BNAadministrator3/chunkward.git
cd chunkward
node chunkward.mjs demo
node chunkward.mjs demo buffered
```

第一条演示故意返回 `1`：417 字节有 416 个单切点，其中 7 个会导致乱码。命令行还会测不等长分块和逐字节分块，后者也会失败，因此显示 `8/418`。第二条是对照，应该显示 `0/418`。

## 接入自己的应用

把现有解析函数包装成一个默认导出的函数。它接收 `Uint8Array[]`，返回可比较的 JSON 值或对应的 Promise。每次调用都要创建新状态，结果里不要放时间戳或随机 ID。如果客户端接收的是 `Response`，可以这样接：

```js
import { asResponse } from './docs/core.mjs';
import { consumeReply } from './your-client.mjs';

export default chunks => consumeReply(asResponse(chunks));
```

将第二行换成自己的模块，保存为 `adapter.mjs`。也可先运行仓库里能直接工作的示例：

```sh
node chunkward.mjs check examples/response.mjs --fixture tools
node chunkward.mjs check examples/stream.mjs --fixture lines
node chunkward.mjs check adapter.mjs --fixture chat --first
node chunkward.mjs check adapter.mjs --fixture chat --plan 138 --json
```

`chat` 检查中文、表情和结束标记；`tools` 交错返回两组工具参数；`lines` 覆盖多行数据、注释和不同换行符；`responses` 使用有名称的文本增量和结束事件。`--input synthetic.bin` 可以换成自己构造的小型原始字节文件。只运行信任的本地代码，错误和 JSON 输出可能包含输入内容。

用 Python 标准库重放网页下载的文件：`python examples/replay.py chunkward-chat-138.json`。或者直接运行 `node chunkward.mjs export 138 | python examples/replay.py`。

## 验证并行工具参数没有串位

运行 `node --test examples/tools.test.mjs`。这个[完整示例](examples/tools.test.mjs)读取 Web `Response`，对同序、逆序、分次返回的两组工具参数分别扫描字节切点，并检查独立定义的预期结果。把 `readCalls` 换成自己的客户端入口即可。

工具参数即使拼错，也可能仍然是合法 JSON。例如两组数据都是城市名，出发地与目的地对调后依然能解析。仅检查整包与分块是否一致就会漏报。应按 `tool_calls[].index` 累积参数，同时检查它们确实属于正确的调用。

## 如何判断结果

退出码 `0` 表示本次方案结果一致，`1` 表示分块后出现差异或异常，`2` 表示参数、环境或整包基准有问题。**一致不代表正确**：如果解析器始终返回空串，也可能通过。请额外断言期望值。单切点扫描不等于覆盖所有分块组合，也不模拟延迟、断网或真实模型。

运行 `node --test` 验证项目。更多细节见[测试接口及重放格式](GUIDE.md)。欢迎提交[最小复现](https://github.com/BNAadministrator3/chunkward/issues/new?template=boundary.md)，请使用原创、虚构的数据，切勿上传真实对话、日志、密钥或他人的代码。
