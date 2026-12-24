# 生图 image/

## 功能清单（workflows/ 里每功能一对文件）
| 功能ID | 功能 | 工作流来源 | 模型（E:\ComfyUI\ComfyUI\models） |
|---|---|---|---|
| text2img | 文案生图 | Qwen-Image 2.1文生图 | qwen_image_2.1_int8 + qwen3vl_8b + qwen_image_2.1_vae |
| refine | 产品精修 | Qwen-Edit单图 | qwen_image_edit_2509_fp8 + qwen3vl_8b + qwen_image_vae |
| sketch | 线稿/写实 | Qwen-Edit单图+条件模板 | 同上 |
| watermark | 一键去水印 | Qwen-Edit单图 | 同上 |
| relief | 图片转浮雕 | Qwen-Edit单图+灰度高度图模板 | 同上 |
| 2dto3d | 图像转立体化 | Qwen-Edit单图 | 同上 |
| blend | 多图融合 | Qwen-Edit多图（≤3张） | 同上 |
| tryon | 详情页/佩戴 | Qwen-Edit多图+条件模板 | 同上 |
| inspiration | 灵感创作 | Qwen-Edit多图（无图切文生图） | 同上 |
| oneclick | 一键设计 | Qwen-Edit多图（无图切文生图） | 同上 |
| free | 自由创作区 | Qwen-Edit多图（无图切文生图） | 同上 |
| multiview | 生成多视图 | Qwen-Edit+Multiple-angles LoRA | 同上 + loras/Qwen-Edit-2509-Multiple-angles |
| upscale | 模糊变高清 | SeedVR2 | seedvr2_7b_int8 + seedvr2_ema_vae |

移除背景（removebg）本地缺 RMBG-2.0 模型+ComfyUI-RMBG 节点，未放工作流，
平台保持禁用引导；模型下载后把工作流放进 workflows/removebg.json + mapping 即可启用。

## 升级方法
ComfyUI 导出 API 格式 JSON 覆盖 `workflows/<功能ID>.json`，节点编号变了改
`<功能ID>.mapping.json`（nodeMapping/defaultParams/fixedParams），重启 worker 验收。
模型文件放 `models/` 或用联接指向 ComfyUI 的 models 目录（见 models/README.md）。
