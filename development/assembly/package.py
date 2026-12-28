from pathlib import Path
import csv
import io
import json
import os
import hashlib
import subprocess
import zipfile

here = Path(__file__).resolve().parent
project = here.parent
output = project.parent.parent / "outputs"
reports = here / "reports"
proof = json.loads((reports / "proof.json").read_text(encoding="utf8"))
library = json.loads((reports / "library.json").read_text(encoding="utf8"))
pairs = json.loads((reports / "pair-library.json").read_text(encoding="utf8"))
assert len(library) == 20 and len(pairs) == 190 and proof["spanMs"] >= 1200000
handbook = """# 潮汐群岛 · 群岛合约

## 游玩

在浏览器中打开交付的 HTML 文件，即可离线运行。原版的三种沙盒风暴情景保留。选择「群岛合约」可接受二十项专属委托之一，也可以任意联签两项。单项和联合委托都在第 72 小时结算。联合委托中的两项必须分别达到 70 分。

合约目录含规则、二十名作者的值班笔记，以及三种调度偏好的参考班表。单合约策略的标准成绩按照对应种子和实际每小时状态重新计算，独立评估另用七个种子。面对不同天气和决策历史，同一条策略的结果可能改变。

在「方案推演」中展开「编排我的十二班」，可从等待、单项策略或联合委托的预存班表开始，逐班改写指令和目标地区。目标可以随当班情况决定，例如自动选择积水最高区。页面显示各班实际执行地点与花费，也会标明因当时条件不符而改为等待的行动。执行一班后可继续修改。最近编辑的草稿保存在当前浏览器中。

「方案推演」可运行同场对照、多天气轨迹、三班滚动调度。联合委托还可重演预存的搭配班表或从当前现场重新搜索到下班。搜索保留有限数量的候选，结果不保证全局最优。在「航行日志」中可导入、导出逐时存档，或回到某一小时分岔。最近五份分支保存在当前浏览器中。航行日志还可逐条撤回干预、重演实际班表并比较终局差异；选两条指令能检查它们共同撤回时的交互作用。

## 从源码构建

解压后在本目录运行以下命令。Node.js 22 或更高版本即可，无需安装第三方依赖。

```sh
node build.cjs --audit
node expansion/check-joints.cjs
node expansion/verify-library.cjs
node research/verify-proof.cjs
```

构建会在同一目录写出「潮汐群岛.html」。第一条命令检查原引擎和二十位作者编写的机制断言。第二条命令对 190 种联签组合各推进 72 小时，检查两份专属状态、资源边界、未生效动作与原始输入是否保持一致。第三条命令重演 480 次单项策略和 380 次配对路线，以核对发布的成绩。第四条命令从归档的逐人计数重新计算共同窗口和各分钟的增量。

要继续改进联合班表，可在完成构建后运行 `node expansion/pair-atlas.cjs` 重新搜索 190 组，再运行 `node expansion/refine-pairs.cjs 30`，对最接近双验收的 30 组逐班试换指令。结果写入 `expansion/reports/pair-candidates.json`。玩家也能在游戏的十二班编辑器里手动修改，比较九条未来天气下的表现。

## 文件

- `modules/` 为原版二十个基础模块，`core.js` 规定每小时的执行顺序。
- `expansion/authors/` 每个编号包含独立机制、作者自测及以实际数值为例的玩家手册。
- `expansion/contracts.js` 和 `joint.js` 管理单合约与联合委托。联签共享一份基础设施状态，每小时按编号顺序执行两个专属规则，两方专属记账分开保存。
- `planner.js`、`expansion/decisions.js` 和 `expansion/portfolio.js` 实现滚动规划、单项建议和联合排班。
- `library.json` 保存单项的三种偏好、逐班指令、标准种子结果和另七个种子的验证记录。候选取向可能收敛到同一组指令。
- `pair-library.json` 保存全部 190 种搭配各自的预存班表、默认种子，以及在交付引擎上复算的两项终局完成度。
- `research/` 保存这次共同开发的汇总、逐分钟观测、逐人终局结果和验证程序源码。工作时长由相同主机时钟及作者回合记录共同核对。

所有数值和阈值都用于这款虚构模拟游戏。
"""
rows = io.StringIO()
writer = csv.writer(rows)
writer.writerow(["作者", "合约", "共同分钟", "可核对候选数", "可核对完整推演数"])
for author in proof["rows"]:
    for i, minute in enumerate(author["minutes"], 1):
        writer.writerow([author["id"], author["name"], i, minute["c"], minute["runs"]])
tmp = here / "source-ready.zip"
with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=8) as z:
    for name in ["core.js","planner.js","style.css","ui.js","app.html"]:
        z.write(project/name, name)
    z.write(project/"build2.cjs","build.cjs")
    for p in sorted((project/"modules").glob("*.js")): z.write(p, "modules/"+p.name)
    for name in ["contracts.js","joint.js","decisions.js","portfolio.js","counterfactual.js","check-reviews.js","review-ui.js","catalog-ui.js","catalog.css","replay.js","district-ledger.js","pair-map.js","shift-editor.js","check-joints.cjs","verify-library.cjs"]:
        z.write(here/name,"expansion/"+name)
    for n in range(1,21):
        for ext in [".js",".test.js",".md"]:
            name=f"{n:02}"+ext
            z.write(here/"authors"/name,"expansion/authors/"+name)
        j=json.loads((here/"live"/f"{n:02}.done.json").read_text(encoding="utf8"))
        j.pop("pid", None)
        z.writestr(f"research/authors/{n:02}.json",json.dumps(j,ensure_ascii=False,separators=(",",":")))
    for name in ["library.json","pair-library.json"]:z.write(reports/name,name)
    z.writestr("README.md",handbook)
    z.write(reports/"proof.json","research/proof.json")
    z.write(here/"evolve.cjs","expansion/evolve.cjs")
    z.write(here/"pair-atlas.cjs","expansion/pair-atlas.cjs")
    z.write(here/"refine-pairs.cjs","expansion/refine-pairs.cjs")
    z.write(here/"open-window.cjs","expansion/open-window.cjs")
    z.writestr("expansion/live/","")
    z.write(here/"record.cjs","research/check-session-evidence.cjs")
    z.write(here/"verify-proof.cjs","research/verify-proof.cjs")
    z.write(reports/"design-iterations.jsonl","research/design-iterations.jsonl")
    z.write(output/"潮汐群岛-二十分钟开发实录.html","research/二十分钟开发实录.html")
    z.writestr("research/逐分钟观测.csv","\ufeff"+rows.getvalue())
with zipfile.ZipFile(tmp) as z:
    assert z.testzip() is None
    verify=here/"package-verify"
    z.extractall(verify)
subprocess.run(["node","build.cjs","--audit"],cwd=verify,check=True)
subprocess.run(["node","research/verify-proof.cjs"],cwd=verify,check=True)
subprocess.run(["node","expansion/verify-library.cjs"],cwd=verify,check=True)
digest=lambda f: hashlib.sha256(f.read_bytes()).hexdigest()
assert digest(verify/"潮汐群岛.html")==digest(output/"潮汐群岛.html"),"源码包构建结果与交付物有差异"
os.replace(tmp,output/"潮汐群岛-源码.zip")
print("Verified reproducible source package, 20 authors, 60 preferences, 190 pairs.")
