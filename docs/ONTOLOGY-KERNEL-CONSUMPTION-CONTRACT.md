# 本体内核消费契约索引

本体内核消费契约以 **`docs/CONSUMER-CONTRACT-ontology-kernel.md`** 为唯一权威页，本文件只保留入口指针，
不再维护独立副本或历史读数。

权威页覆盖：

- 入口 `@agentix-e/cortex-core/ontology`、69 条保证导出（30 核心本体值 + 9 主机链接端口 + 28 编译闸门与
  冻结层 + 2 对齐端口）与 121 项能力行；
- 构建闭包 55 模块 / 161 说明符、入口闭包 881,224 B（预算 904 KiB）、bundle 基线（根 58,746 B gzip、
  `./ontology` 77,285 B gzip）；
- S 编译与指纹、`checkDl` 端点规则、F 函数 DSL / 试跑 / 目录、G 图快照 / 门禁 / 合并、`compileKernel`
  十项 `kernelId`、`mutateKernel` 拒绝、`executeKernel` span（逻辑 tick，无墙钟）、`σ` 受控 patch 与
  评分算术的不变量；
- 配置输入、按函数分列的拒绝码闭集、纯值约束；
- 中性可运行示例（`urn:example:Order` / `urn:example:Customer`）与消费方一致性套件
  `tools/ontology-conformance.mjs` 的输入 / 报告字段与版本规则（代码侧 issue `AgentiX-E/cortex#6`）。

一切数字以 `AgentiX-E/cortex` 构建产物与门禁脚本的实测为准；本文不重复维护计数。
