# v6.7

## 范围
- 师姐复用现有 nurse_hy_v2，运行时只将制服粉色区域换浅蓝，保留白帽、脸和身体；未接入 *_hy3 或任何新头资产。
- 镜头增加门框/柜体遮挡与三条探测线。墙角严重挤压时一次选定可用朝向，避免每帧择向反转导致卡死俯视。
- 小屏名牌不再以重叠作为兜底；连击移至右侧，名牌和对白避让触摸按钮。
- 手机端保守角色包围球视锥裁剪；10米之外关闭角色描边壳，保留人物本身。

## FEEDBACK_v67_ending
- 腾空蓄势与720°旋转后扫中7人；旋转1.8秒、命中间隔140ms，慢动作安排在旋转/命中，不在命中后长时间空等。
- 支撑脚水平锁点，额外腾空高度最高0.24米；保留原骨骼贴地机制。完整旋转结束才收势。
- 7人飞往分开的真实墙面落点，身体轴距墙约0.72–0.78米、脚下悬空，保留撞墙尘效/音效和冻结姿态；不撞到椅子便停。
- 最后一人挂墙后约3秒展示（1.4秒残局+1.6秒收势），随后800ms淡出画面，再显示结束卡。
- 恢复曾误写在行注释里的最后一击boom/kick/slam音效调用。

## 验收记录
- node --check: game.js/i18n.js/tools/playtest_v67.mjs。
- 首轮全套：_work/v67/resume_all.log（中英整局、真实键盘/触摸事件、小屏横竖、标签/血条重叠0、浏览器errors none）。
- 墙面落点版整局：_work/v67/release_zh.log、release_en.log，均ENDING OK/errors none；随后结尾转角与构图精修由final_outward_ending.log复验。
- 最终死角：_work/v67/release_wall.log，7个测试位置camLift/camSq均0、遮挡列表为空。
- 最终结尾：_work/v67/final_outward_ending.log（中英逐帧、7人wall、720°、fade=0）。
- 性能：_work/v67/resume_perf.log。Mac Chromium模拟手机844×390 DPR1.5，3处p50=16.6ms，p95=18.6–19.3ms；不是实体手机测量。
- 亲自审图：senior_front.png、senior_pair.png、pt_wall_corner.png、ui_zh_667x375_hpbars.png、end_{zh,en}_spin_*.png、end_{zh,en}_ending_4*.png、end_{zh,en}_ending_5c_fly.png、end_{zh,en}_ending_6a_lying.png，均在_work/v67/。

## 备份/发布约束
- 原始备份 _work/v67_backup/；本轮续接前备份 _work/v67_resume_backup/。
- 复用 /Users/rowan/tmp/nurse-game-v66 发布checkout；只发布game.js、index.html、i18n.js与本说明，不发布新模型/头资产。
- 局限：拥挤贴身命中存在预期肢体接触；未把三角网格穿插自动检测宣称为0。挂墙姿态/地面与墙面间隙以截图审查为准。
