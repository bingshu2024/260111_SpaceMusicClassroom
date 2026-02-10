# 🌌 Escapism / 现实逃逸

> "To escape is not to hide, but to create a line of flight." — Gilles Deleuze
>
> “逃逸不是躲藏，而是创造一条逃逸线。”

![Project Status](https://img.shields.io/badge/Status-Experimental-blueviolet)
![Preview](preview.png)
![Tech Stack](https://img.shields.io/badge/p5.js-WebGL-pink)
![Interaction](https://img.shields.io/badge/MediaPipe-Hand_Tracking-orange)

## 📖 核心概念 / Concept

**Escapism** 是一个基于 Web 的交互式视听艺术装置。它隐喻了现代性下的自我困境与逃逸渴望。

屏幕不仅仅是显示器，它是一面**数字镜像**。初始状态下，用户看到的是被技术包裹的自我——一个由液态金属（Liquid Silver）构成的封闭圆环，象征着坚固的现实秩序与自我规训。

然而，交互赋予了观众“破坏”的权利。当你向着屏幕张开手掌，试图推开这层镜像时：
1.  **现实崩解**：液态圆环开始剧烈震荡、扭曲、断裂。
2.  **重力逃逸**：你将窥见镜像背后的“技术原野”——一个没有重力的虚空。
3.  **偏斜粒子**：原本上升或下降的线性叙事被打破，数据尘埃以“偏斜”（Clinamen）的姿态在真空中漂浮。

这不仅是一个游戏，更是一次关于**“推开自我，进入异质空间”**的哲学实验。

## 🎮 交互指南 / How to Interact

1.  **允许权限**：打开网页，允许浏览器访问摄像头。
2.  **面对镜像**：保持手部在摄像头可视范围内。
3.  **常态（秩序）**：自然放松或握拳。你会看到一个完美的、流动的银色圆环，伴随着规律的电子音乐。
4.  **逃逸（破坏）**：
    * **张开手掌 (Open Palm)**：用力张开五指，仿佛要推开屏幕。
    * **效果**：音量骤增，声音失真；银色圆环破裂消失；背景的深空粒子显露。

## 🎨 视觉美学 / Visual Identity

本项目遵循 **"Post-Internet Void"** 设计语言：

* **Media Silver (#C0C0C0)**: 象征技术媒介的冷峻与液态流动感。
* **Fuite Blue (#A5B4FC)**: 代表逃逸线的能量，一种瞬间的电子闪烁。
* **Void Black (#05050A)**: 深邃的背景底噪，承载着无限的数据尘埃。

## 🛠 技术栈 / Tech Stack

* **[p5.js](https://p5js.org/)**: 核心视觉渲染引擎。
* **WebGL / GLSL Shaders**: 用于渲染具有菲涅尔效应（Fresnel Effect）的液态金属材质和 3D 粒子系统。
* **[MediaPipe Hands](https://google.github.io/mediapipe/solutions/hands)**: 谷歌开发的机器学习模型，用于实时手部骨骼追踪。
* **[Tone.js](https://tonejs.github.io/)**: Web Audio API 封装库，用于生成生成式音乐与音效处理。

## 📦 本地运行 / Installation

如果你想在本地机器上运行或修改此项目：

1.  克隆仓库：
    ```bash
    git clone [https://github.com/bingshu2024/260111_SpaceMusicClassroom.git](https://github.com/bingshu2024/260111_SpaceMusicClassroom.git)
    ```
2.  进入目录：
    ```bash
    cd 260111_SpaceMusicClassroom
    ```
3.  启动本地服务器（由于摄像头权限限制，必须使用 HTTPS 或 Localhost）：
    * 推荐使用 VS Code 插件 **Live Server**。
    * 或者使用 Python: `python -m http.server`

## 🔗 在线体验 / Live Demo

点击下方链接直接进入逃逸空间：
👉 **[Launch Escapism](https://bingshu2024.github.io/260111_SpaceMusicClassroom/)**

---

## 📝 版权 / License

本项目采用 MIT 许可证。
Designed & Developed by **Bingshu**. 
*Part of the "Tech-Medium Research" series, 2026.*