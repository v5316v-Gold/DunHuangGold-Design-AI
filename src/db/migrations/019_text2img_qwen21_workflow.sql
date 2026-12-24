-- ============================================================
-- 019 · 文案生图工作流对齐 Qwen-Image 2.1（2026-12-24 真机验收）
-- 此前绑 SDXL 占位工作流：中文提示词不对题、分辨率/比例/种子未注入。
-- 改绑本地 Qwen-Image 2.1（int8 UNET + qwen3vl CLIP + 2.1 VAE），
-- node_mapping 补齐 prompt/negativePrompt/width/height/seed。
-- 幂等：每次启动把 text2img 绑定校准到此版本。
-- ============================================================
UPDATE comfyui_configs
SET workflow_json = '{"1":{"class_type":"UNETLoader","inputs":{"unet_name":"qwen_image_2.1_int8_convrot.safetensors","weight_dtype":"default"}},"2":{"class_type":"CLIPLoader","inputs":{"clip_name":"qwen3vl_8b_bf16.safetensors","device":"default","type":"qwen_image"}},"3":{"class_type":"VAELoader","inputs":{"vae_name":"qwen_image_2.1_vae_bf16.safetensors"}},"4":{"class_type":"TextEncodeQwenImage21","inputs":{"clip":["2",0],"negative_prompt":"","prompt":"{{prompt}}","resolution":1024,"vae":["3",0]}},"5":{"class_type":"EmptyLatentImage","inputs":{"batch_size":1,"height":1024,"width":1024}},"6":{"class_type":"KSampler","inputs":{"cfg":1,"denoise":1,"latent_image":["5",0],"model":["1",0],"negative":["4",1],"positive":["4",0],"sampler_name":"euler","scheduler":"simple","seed":0,"steps":25}},"7":{"class_type":"VAEDecode","inputs":{"samples":["6",0],"vae":["3",0]}},"8":{"class_type":"SaveImage","inputs":{"filename_prefix":"dunhuang-text2img","images":["7",0]}}}'::jsonb,
    node_mapping = '{"prompt": ["4", 0], "negativePrompt": ["4", 1], "width": ["5", 0], "height": ["5", 1], "seed": ["6", 0]}'::jsonb,
    default_params = '{"width": 1024, "height": 1024, "steps": 25, "cfg": 1}'::jsonb,
    description = '文案生图（Qwen-Image 2.1 本地，中文提示词）',
    updated_at = now()
WHERE feature_id = 'text2img';
