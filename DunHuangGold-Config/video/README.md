# 生视频 video/

待接入：本地 MiniMax H3 模型已在 E:\ComfyUI\ComfyUI\models（H3 fl2va/ref2va 等），
工作流尚未绑定到平台，workflows/ 暂不放文件，不编造占位。

计划功能：text2video（SD 2.0文生视频）、img2video（图转视频V1）、
img2video-v2（首尾帧）、video-sd25（SD 2.5，API优先）。

接入方法与生图相同：ComfyUI 导出 API 格式 JSON 放 `workflows/<功能ID>.json`，
配 `<功能ID>.mapping.json`，重启 worker 后配置中心来源显示「配置文件夹」。
视频模型放 `models/` 或联接 ComfyUI models（见 models/README.md）。
