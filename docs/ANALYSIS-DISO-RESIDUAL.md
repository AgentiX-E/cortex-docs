# 残差解剖：DISO Task 1 剩下的 26 格与 8 个可判假阳分别卡在哪一层

> 读数来源：run **`51009129955`** 的 `diso-completions.json`、`diso-report.json` 与提交头 **`7958080e`** 的本地重放（`tools/diso-global.mjs --input /tmp/diso-cases.json --out /tmp/replay-510.json --emit-rdf /tmp/rdf-510 --completions /tmp/diso-completions.json`）。本文全部结论由已归档产物与官方参考离线复算得出，**¥0**，没有新的模型派发。
>
> 结论先行：`R+` micro F1 **0.9656** 之上还剩 **26 格漏格 + 8 个可判假阳**。漏格里 **8 格**候选已送达但模型三票弃权，**2 格**被同案其他已选对占用目标，**1 格**同源两个同名金标只取其一（`ORGANISATION`；§9 更正），**3 格**的源或目标已被同案另一对占用，**12 格**连候选都没有（其中 1 格是属性桶本身不唯一）。6 条新确定性规则在这 34 格上离线模拟后全部否决：最好的也只有 **2 TP / 5 可判假阳**，没有任何一条能在零新增可判假阳的前提下通过。
>
> **§9 补记（2026-12-22，¥0）**：归档的 `--class-context definition` 运行在这 9 个 A/C 格上 **0 修复、新增 2 个可判假阳**；默认提示本就带父类与 types/aliases，而这 9 格没有任何父类/类型名重叠。A/C 桶的提示层两条路均已被证否，「候选上下文预登记」不再立。

## 1. 为什么先做残差解剖

从 §236.314 到 §236.320 的六个增量把 `R+` micro F1 从 0.9546 推到 0.9656，每轮都在加确定性扩展通道，而每轮新增的通道只覆盖了 3–11 对中的少数金标。到 0.9656 时，继续「想到一条名称规则就上线」的边际收益已经很难预估：**一个候选规则能触碰到的残差只有 34 格**，而规则只要在已有 683 对之外多收一个可判假阳，precision 就会从 0.9830 往下掉。

所以在立下一份预登记之前，先把这 34 格逐格摊开，回答三个问题：

1. 每一格是在**候选生成**时就丢了，还是在**模型选择**时丢的，还是在**合并唯一性约束**时丢的？
2. 剩下这 34 格里，有没有**不花模型、只加规则**就能零假阳拿下的格？
3. 如果只能从**提示/候选层**动刀，真正能动的目标有几格、值多少钱？

## 2. 总账：26 漏格、8 可判假阳落在六个本体对上

| 本体对 | 预测对数 | TP | 可判 | 漏格 | 可判假阳 | `R+` F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `brick-smartenv` | 58 | 18 | 19 | 0 | 1 | 0.9730 |
| `city-brick` | 34 | 16 | 17 | 3 | 1 | 0.8889 |
| `jc3iedm-brick` | 142 | 71 | 71 | 4 | 0 | 0.9726 |
| `jc3iedm-facility` | 45 | 43 | 44 | 0 | 1 | 0.9885 |
| `jc3iedm-mio` | 299 | 259 | 260 | 8 | 1 | 0.9829 |
| `thinkhome-brick` | 105 | 55 | 59 | 11 | 4 | 0.8800 |
| **合计** | **683** | **462** | **470** | **26** | **8** | **micro 0.964509** |

重放与运行产物逐字段相等：`R+` micro P **0.982979** / R **0.946721** / F1 **0.964509**，macro F1 **0.947649**；`R` micro F1 **0.902417**、macro F1 **0.848149**。

## 3. 26 格漏格的五个根因

判据来自两份产物：候选清单（`/tmp/items.json` 的 `items` / `individualItems`）说明「候选有没有送到」；`diso-completions.json` 与重放 RDF 说明「选中了谁、谁占用了目标」。按根因分桶：

| 桶 | 定义 | 格数 | 占比 |
| --- | --- | ---: | ---: |
| **A 模型弃权** | 候选已含金标目标（1 或 2 个候选），`repeat=3` 后该源无选中对 | **8** | 30.8% |
| **B 目标被同案其他对占用** | 候选只有金标目标，但目标已由同案另一源占用 | **2** | 7.7% |
| **C 同源双金标只取一** | 候选 2 个同名目标且**两者都是 R+ 金标**，模型只选了 1 个（§9 更正） | **1** | 3.8% |
| **D 被同案已有对挤出** | 无候选；源或目标已被同案另一对（其中 3 个是错误/其他通道对）占用 | **3** | 11.5% |
| **E 候选生成空白** | 无候选，源与目标都空闲；名称/别名/定义都没有给出可配对信号 | **12** | 46.2% |

逐格清单（局部名缩写，完整 IRI 见参考 `*.silver.rdf`）：

| # | 本体对 | 源 → 目标 | 桶 | 证据 |
| ---: | --- | --- | --- | --- |
| 1 | `city-brick` | `unitYear → BrickTag#Unit` | D | 无候选；源已被同案 `unitYear → qudt#YR`（可判假阳）占用 |
| 2 | `city-brick` | `document#Reference → 2020#SetpointReference` | E | 无候选 |
| 3 | `city-brick` | `workspace#Space → rec#Space` | A | 2 候选（`Brick#Space` / `rec#Space`），无选中 |
| 4 | `jc3iedm-brick` | `ACTION → 2020#Action` | B | 单候选；目标被同案 `Action → 2020#Action` 占用 |
| 5 | `jc3iedm-brick` | `Control_zone → rec#AccessControlZone` | A | 单候选（`token-overlap`），无选中 |
| 6 | `jc3iedm-brick` | `AFGHAN → CCY_AFN` | E | 无候选 |
| 7 | `jc3iedm-brick` | `SUPPRT → BrickTag#Aid` | E | 无候选 |
| 8 | `jc3iedm-mio` | `Association → wordnet#Organization` | E | 无候选 |
| 9 | `jc3iedm-mio` | `…Has_as_a_component → Service#Component` | E | 无候选 |
| 10 | `jc3iedm-mio` | `CONVOY → Caravan` | E | 无候选 |
| 11 | `jc3iedm-mio` | `Depot__not_otherwise_specified → Depot` | E | 无候选 |
| 12 | `jc3iedm-mio` | `Human → foaf#Person` | D | 无候选；目标被同案 `PERSON → foaf#Person` 占用 |
| 13 | `jc3iedm-mio` | `Medical_facility__hospital → Hospital` | E | 无候选 |
| 14 | `jc3iedm-mio` | `Navigation → NavigationSystem` | E | 无候选 |
| 15 | `jc3iedm-mio` | `ORGANISATION → wordnet#Organization` | C | 2 同名候选（`foaf` / `wordnet`）**均为 R+ 金标**；模型选 `foaf`（计 TP），漏 `wordnet` |
| 16 | `thinkhome-brick` | `wgs84_pos#Point → Brick#Point` | A | 2 候选（`Brick#Point` / `rec#Point`），无选中 |
| 17 | `thinkhome-brick` | `BuildingOntology#Enthalpy → Brick#Enthalpy_Setpoint` | E | 无候选 |
| 18 | `thinkhome-brick` | `BuildingOntology#Window → rec#Window` | B | 单候选；目标被同案 `EnergyResourceOntology#Window → rec#Window`（可判假阳）占用 |
| 19 | `thinkhome-brick` | `DimmerSwitch → Brick#Dimmer` | E | 无候选 |
| 20 | `thinkhome-brick` | `Gas → BrickTag#Gas` | A | 个体，2 同名候选（`Brick#Gas` / `BrickTag#Gas`），无选中 |
| 21 | `thinkhome-brick` | `Heat → BrickTag#Heat` | A | 个体，2 候选（`qudt#Heat` / `BrickTag#Heat`），无选中 |
| 22 | `thinkhome-brick` | `OnOffSwitch → Brick#Switch` | D | 无候选；目标被同案 `EnergyResourceOntology#Switch → Brick#Switch` 占用 |
| 23 | `thinkhome-brick` | `Water → Brick#Water` | A | 个体，2 同名候选（`Brick#Water` / `BrickTag#Water`），无选中 |
| 24 | `thinkhome-brick` | `DeviceStatusProfile → 2020#DeviceStatus` | A | 单候选（`token-overlap`），无选中 |
| 25 | `thinkhome-brick` | `Hail → Brick#Hail` | A | 个体，2 同名候选（`Brick#Hail` / `BrickTag#Hail`），无选中 |
| 26 | `thinkhome-brick` | `WeatherOntology#hasValue → rec#value` | E | 无候选；属性桶不唯一（见 §5） |

一个容易被忽略的事实：**A 桶 8 格全部落在「候选 ≤2、模型选择弃权」上**，其中 **6 格**是两候选同名歧义（类 `Space`、`Point` 与个体 `Gas`、`Heat`、`Water`、`Hail`），**2 格**是单候选（`Control_zone`、`DeviceStatusProfile`）。弃权不是程序错误——`choices` 协议要求模型在候选中点名，模型在歧义时选择不答；要让这 8 格变成 TP，必须改提示或给候选补上**区分信号**（定义文本、父类、域/值域），这属于模型选择层而不是确定性规则层。

## 4. 8 个可判假阳的出处

| # | 本体对 | 预测对 | 产生通道 |
| ---: | --- | --- | --- |
| 1 | `brick-smartenv` | `Brick:Region → DUL:Region` | 模型选择 |
| 2 | `city-brick` | `time#unitYear → qudt#YR` | 初始词法/规范通道 |
| 3 | `jc3iedm-facility` | `Depot__missile_ammunition → ont00000220` | 模型选择 |
| 4 | `jc3iedm-mio` | `FOOT → geo-measurement:Foot` | 初始词法/规范通道 |
| 5 | `thinkhome-brick` | `BuildingOntology#Space → Brick#Space` | 模型选择（两候选里选错，金标是 `rec#Space`） |
| 6 | `thinkhome-brick` | `EnergyResourceOntology#Lobby → Brick#Lobby` | 模型选择 |
| 7 | `thinkhome-brick` | `EnergyResourceOntology#Thermostat → rec#ThermostatEquipment` | 模型选择 |
| 8 | `thinkhome-brick` | `EnergyResourceOntology#Window → rec#Window` | 模型选择（占用了金标 `BuildingOntology#Window` 的目标） |

8 个里 **6 个由模型在候选里选出**，2 个来自确定性通道。第 5 与第 8 格说明：`thinkhome-brick` 的 4 个可判假阳里有 2 个与漏格互为镜像——同名两候选（`Space`）或同目标两源（`Window`）的归属选反了。这类错误不是增加候选能修的；归档运行证明**给候选加定义证据也不能修**（§9：9 个 A/C 格 0 修复、新增 2 个可判假阳）。

## 5. 属性残差 `WeatherOntology#hasValue → rec#value`

`thinkhome` 一侧 `propertyMeta` 里 `hasValue` 出现 3 次（`ActorOntology`、`ProcessOntology`、`WeatherOntology`，均为 `datatype`），`brick` 一侧 `propertyMeta` 中 label 折合后为 `value` 的属性有 2 个（`Brick#value` 与 `rec#value`，均 `datatype`）。`extendDisoPropertyPairs` 的两级键（去 `has`/`is` 前缀、去 `at/in/of/on` 虚词）都会把这三个源属性折叠到同一个 `value` 键上，**源侧 3 个、目标侧 2 个都不是单例**，函数按设计拒绝猜测。

参考只对齐 `WeatherOntology#hasValue` 而非另外两个，区分信号只可能来自属性的**定义域/值域**——当前 fixture 的 `propertyMeta` 只保留 `kind` 与 `label`，不带 `domain`/`range`，所以在这一层无论怎么改名称规则都到不了它。结论：**该格在当前 fixture 下结构性不可达**；要碰它只能先扩展本体抽取器把属性域/值域带入 fixture，那是一次工具链变更，需要单独评估是否会影响既有 683 对的回声（`propertyMeta` 变了，所有属性通道都要重放）。

## 6. 六条被否决的确定性候选规则

在 683 对重放之上直接离线模拟（不改代码、不派发），每条规则都只看未匹配源与未占用目标：

| 规则 | 候选对 | 金标 TP | 可判假阳 | 判定 |
| --- | ---: | ---: | ---: | --- |
| 单候选 + label 折叠相等 → 确定性准入 | 0 | 0 | 0 | 无新增 |
| 以已匹配父类为锚、未占用子类唯一 | 13 | 0 | 0 | 全错，无收益 |
| 未占用目标 + token 包含 + Jaccard 0.5 唯一单候选 | 7 | 2（`Navigation→NavigationSystem`、`DimmerSwitch→Dimmer`） | 5 | **否决** |
| 类定义 `note` 词袋（J≥0.35、重叠≥3、领先 0.1） | 若干 | 0 | 1 | **否决** |
| 同折叠 label 已匹配源的目标复制 | 716 | 1（`ACTION→Action`） | 大量 | **否决** |
| token 包含普查（未覆盖源） | 849 源 | — | 海量泛化头词 | **否决** |

补充两条负面事实：
- **单候选条目**共 25 条在「未匹配源 + 未占用目标」下成为候选，其中只有 2 条与金标相关（`Control_zone`、`DeviceStatusProfile`），其余多为 `…Object → Object`、`…State → state`、`Site → Site` 这类泛化头词条目，所以「单候选直接准入」会引入的可判假阳远大于收益。
- **`same-name` 复制**规则在 716 个提案里只命中 1 个 TP，而且那 1 个（`ACTION→Action`）恰好是 B 桶里被同案另一对占用目标的格——放开它会同时把一大片同名泛化词带进来。

## 7. 对下一轮的意义

1. **确定性通道的收益已经枯竭**：26 格漏格里只有 6 格（B+C+D）是「已有信号但被占用/选错」，其余 20 格（A+E）要么模型弃权、要么候选生成根本没看到。再针对名称做规则，最多在这 6 格里打转，且 §6 的模拟显示没有零假阳方案。
2. **唯一还能动的不是规则，是候选质量与选择；候选上下文这条路已被归档运行证否**（§9）：
   - A 桶 8 格（单候选/双候选弃权）与 C 桶 1 格（同源双金标只取一）需要的「区分信号」在默认 `choices` 提示里已经全部带上——父类（类）与 types/aliases（个体）本就在提示行中；全量候选里父类名重叠仅 **8/126**、类型名重叠 **0/136**，这 9 格全部为 0 重叠。剩下的只有定义文本，而归档的 `--class-context definition` 运行（run `50730565575`）在这 9 格上 **0 修复、新增 2 个可判假阳 + 1 个不可判预测**。
   - E 桶 12 格（同义语义鸿沟如 `Human→Person`、`CONVOY→Caravan`、`Association→Organization`）只能靠定义级语义，不在名称规则能力范围内。
3. **`thinkhome-brick` 是全局短板**（F1 0.8800，26 漏格占 11、8 可判假阳占 4）：其 6 个 A 桶格在定义上下文里 0 修复，4 个个体格连提示都不受 `classContext` 影响（个体提示始终带 types/aliases）。
4. **不派发新实验、不新增预登记**：现有 27 份预登记保持 27 closed / 0 open，`prereg-status --check` 仍为 GATE PASS。§236.321 留下的 `PREREGISTRATION-DISO-CANDIDATE-CONTEXT.md` **不再立**——它要验证的「给 A/C 桶候选附定义/父类」已被归档运行直接覆盖。DISO Task 1 停在 **0.9656**；剩余可达上限是候选 oracle **0.9730**，但已知可泛化的信号已穷尽（确定性规则 §6、定义上下文 §9、`verdicts` 格式 §236.298/301、补全冲突消解 §236.310 均为负结果），工作重心转向 LME-S 未达行、`I8` 与竞品 harness。

## 8. 复现命令

```sh
# 1) 用本次归档补全重放提交头 7958080e 的全局通道
node tools/diso-global.mjs \
  --input /tmp/diso-cases.json \
  --out /tmp/replay-510.json \
  --emit-rdf /tmp/rdf-510 \
  --completions <artifact>/diso-completions.json

# 2) 逐对对照官方 R+ 参考，列出漏格与可判假阳
python3 /tmp/diso-official/score_global.py \
  /tmp/rdf-510/thinkhome-brick.rdf \
  /tmp/diso/rplus/thinkhome-brick.silver.rdf

# 3) 候选与选中对照：/tmp/items.json 的 items/individualItems 对 /tmp/diso-completions.json 的 completions
```

## 9. 补记（§236.322，2026-12-22，¥0）：桶 C 事实更正、9 个 A/C 格的定义上下文取证与结构信号普查

**一、桶 C 的事实更正**。`jc3iedm-mio` 的 `ORGANISATION` 在 `R+` 参考里有两个金标：`ORGANISATION → foaf#Organization` 与 `ORGANISATION → wordnet#Organization`（`jc3iedm-mio.silver.rdf` 中 `=` 单元去重后 267 对）。本轮发布运行的预测里有 `foaf`，官方 `score_global.py` 计为 **TP**；因此 §236.321 把该格写成「模型选 `foaf` 而非金标 `wordnet`」不准确：`foaf` 同样是金标，缺的是第二个金标，属于**同源双金标只取其一**（召回漏），不是选错。六个本体对里「多金标源」共 14 个（`jc3iedm-brick` 9、`jc3iedm-mio` 5），除 `ORGANISATION` 外全部被完整选出，只有这 1 个是部分命中。§2 的 26 格与 8 个 JFP 计数不变。

**二、9 个 A/C 格在归档 `definition` 运行里的表现**。§236.299 的 run `50730565575`（`--class-context definition`、`deepseek-chat`、`repeat=3`、84 calls、74,142 + 7,394 tokens、¥0.207436；`R+` micro P 0.9683 / R 0.8770 / F1 0.9204，tp 428 / 可判 442 / 预测 551 / 参考 488；该运行在个体别名等六个扩展之前，整表数字不与 0.9656 直接相减）的 `diso-completions.json` 与本次重放逐源对照：

| # | 格 | 桶 | R+ 金标 | `none` 运行选 | `definition` 运行选 | 判定 |
| ---: | --- | --- | --- | --- | --- | --- |
| 1 | `city-brick` `Workspace/3.0/workspace#Space` | A | `rec#Space` | 无 | `Brick#Space` | 新增**可判假阳** |
| 2 | `jc3iedm-brick` `Control_zone` | A（单候选） | `rec#AccessControlZone` | 无 | 无 | 不变 |
| 3 | `jc3iedm-mio` `ORGANISATION` | C | `foaf` + `wordnet` | `foaf`（TP） | `foaf`（TP） | 不变（仍漏 `wordnet`） |
| 4 | `thinkhome-brick` `wgs84_pos#Point` | A | `Brick#Point` | 无 | `rec#Point` | 新增**可判假阳** |
| 5 | `thinkhome-brick` `Gas` | A（个体） | `BrickTag#Gas` | 无 | 无 | 不变（个体提示不受 `classContext` 影响） |
| 6 | `thinkhome-brick` `Heat` | A（个体） | `BrickTag#Heat` | 无 | 无 | 不变 |
| 7 | `thinkhome-brick` `Water` | A（个体） | `Brick#Water` | 无 | 无 | 不变 |
| 8 | `thinkhome-brick` `Hail` | A（个体） | `Brick#Hail` | 无 | 无 | 不变 |
| 9 | `thinkhome-brick` `DeviceStatusProfile` | A（单候选） | `2020#DeviceStatus` | 无 | 无 | 不变 |

另在 `city-brick` 多出 1 条不在参考源/目标集合内的预测 `CityOWL/CWA/3.0/workspace#Space → Brick#Space`（可计入 `|A|`，但不计可判）。合起来：9 格 **0 修复**、**2 个新增可判假阳**、1 个新增不可判预测、6 格不变。这否定了「给 A/C 桶候选附定义文本」的路线：定义既没有让模型选中金标，还把 2 个格推向错误候选（两个新 JFP 的源 `Workspace/3.0/workspace#Space` 与 `wgs84_pos#Point` 都在 `R+` 的源实体集合里，按官方规则属于可判假阳）。

**三、结构信号普查**。默认提示（`classContext: none`）本就把父类（类）与 types/aliases（个体）写进候选行（`describeClass` 与 `buildDisoIndividualCompletionPrompt`）。对 `/tmp/items.json` 全量统计：**126** 条类候选条目里只有 **8** 条与某个候选共享父类名；**136** 条个体候选条目里 **0** 条与候选共享类型名；上述 9 个 A/C 格全部为 0 重叠（`FinalEnergy`/`UsefulEnergy`/`WeatherCondition` 对 `Substance`/`Tag`/`QuantityKind`；`AbstractFeatureWithLifespan`/`CONTROL-FEATURE-TYPE`/`OBJECT-ITEM`/`Profile` 对 `Location`/`Resource`/`Zone`/`Agent`/`EnumerationKind`）。因此「用父类/类型做确定性消歧」在这一层没有可用的信号。

**四、复现命令**（全部离线，无需模型）：

```sh
# 1) 定义上下文运行在 9 格上的选择（对照 /tmp/run51009129 的 none 运行）
python3 - <<'PY'
import json
def local(u): return u.split('#')[-1].split('/')[-1]
for tag, p in (('none','/tmp/run51009129/diso-completions.json'),('def','/tmp/defart/diso-completions.json')):
    d=json.load(open(p))['completions']
    rows=[x for x in d['thinkhome-brick']+d['city-brick']+d['jc3iedm-brick']+d['jc3iedm-mio']
          if local(x['source']) in {'Point','Gas','Heat','Water','Hail','DeviceStatusProfile','Control_zone','Space','ORGANISATION'}]
    print(tag, [(local(x['source']), local(x['target'])) for x in rows])
PY

# 2) 结构与参考核对
python3 /tmp/diso-official/score_global.py /tmp/rdf-510/jc3iedm-mio.rdf \
  /tmp/diso/rplus/jc3iedm-mio.silver.rdf
grep -n "Organization" /tmp/diso/rplus/jc3iedm-mio.silver.rdf
```

**五、下一步的含义**：A/C 桶的提示层两条路（定义文本、父类/类型结构）均已证否；E 桶 12 格需要语义层；剩余上限是候选 oracle 0.9730，但本层没有可泛化的零假阳信号。DISO Task 1 保持发布读数 **0.9656**，不再在该线上立新预登记。
