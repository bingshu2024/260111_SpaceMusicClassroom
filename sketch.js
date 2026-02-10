let hands;
let camera;
let handDistance = 0; // 手指开合距离 (0-1)
let handDistance2 = 0; // 第二只手的距离
let synth, synth2; // 两个合成器
let fft, loop;
let particles = [];
let ripples = [];
let currentStyle = "default";

// 双手位置和运动追踪
let leftHandPos = { x: 0, y: 0, prevX: 0, prevY: 0, velocity: 0 };
let rightHandPos = { x: 0, y: 0, prevX: 0, prevY: 0, velocity: 0 };

// 3D 镜面视差效果
let mirrorTilt = { x: 0, y: 0, targetX: 0, targetY: 0 };

// 鼓掌检测
let lastHandDistance = 999; // 上次双手之间的距离
let clapCooldown = 0; // 鼓掌冷却时间
let isBurstActive = false; // 是否正在爆破效果中

// Strudel 相关变量
let strudelPattern = null; // 当前运行的 Strudel 模式
let strudelEngine = null; // Strudel 引擎

// 技术原野粒子系统 - 背景层
let wildernessParticles = [];
const NUM_PARTICLES = 400; // 2D模式下适度的粒子数量

// 1. 初始化手势识别 (MediaPipe)
async function setupMediaPipe() {
    const videoElement = document.getElementById('webcam');
    const statusElement = document.getElementById('status');

    console.log("开始初始化摄像头...");
    statusElement.innerText = "正在初始化摄像头...";

    // 检查视频元素是否存在
    if (!videoElement) {
        console.error("找不到 video 元素");
        statusElement.innerText = "错误: 找不到视频元素";
        return;
    }

    hands = new Hands({
        locateFile: (file) => {
            console.log(`加载 MediaPipe 文件: ${file}`);
            return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
        }
    });

    hands.setOptions({
        maxNumHands: 2, // 支持双手
        modelComplexity: 1,
        minDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5
    });

    hands.onResults(onResults);

    try {
        console.log("创建 Camera 对象...");
        camera = new Camera(videoElement, {
            onFrame: async () => {
                await hands.send({ image: videoElement });
            },
            width: 640,
            height: 480
        });

        console.log("启动摄像头...");
        await camera.start();

        console.log("摄像头启动成功!");
        statusElement.innerText = "摄像头已启动 - 请将手放在摄像头前";
        statusElement.style.color = "#34C759"; /* Apple green */

    } catch (error) {
        console.error("摄像头启动失败:", error);
        statusElement.innerText = "摄像头启动失败";
        statusElement.style.color = "#FF3B30"; /* Apple red */

        // 检查是否是 HTTPS 问题
        if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
            alert("⚠️ 摄像头需要 HTTPS 或 localhost 环境\n\n当前协议: " + location.protocol + "\n\n解决方法:\n1. 使用本地服务器 (localhost)\n2. 或使用 HTTPS");
        }

        // 检查是否是权限问题
        if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
            alert("⚠️ 摄像头权限被拒绝\n\n请在浏览器地址栏右侧允许摄像头访问，然后刷新页面。");
        } else {
            alert("摄像头启动失败: " + error.message + "\n\n请打开浏览器控制台 (F12) 查看详细错误信息");
        }
    }
}

function onResults(results) {
    if (results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
        const handCount = results.multiHandLandmarks.length;

        // 处理第一只手
        const lm1 = results.multiHandLandmarks[0];
        const handedness1 = results.multiHandedness[0].label; // "Left" 或 "Right"

        // 计算手掌中心点 (使用手腕点0和中指尖点12)
        const palmX1 = (lm1[0].x + lm1[12].x) / 2;
        const palmY1 = (lm1[0].y + lm1[12].y) / 2;

        // 更新 3D 镜面倾斜效果 - 使用中指指根作为锚点
        updateMirrorTilt(lm1[9]);

        // 计算手部移动速度
        const velocity1 = dist(palmX1, palmY1, leftHandPos.prevX, leftHandPos.prevY);
        leftHandPos.prevX = palmX1;
        leftHandPos.prevY = palmY1;

        // 计算大拇指尖(4)和食指尖(8)的距离
        handDistance = dist(lm1[4].x, lm1[4].y, lm1[8].x, lm1[8].y);

        // 根据手的位置分配到左右手追踪
        if (handedness1 === "Left") {
            leftHandPos.x = palmX1;
            leftHandPos.y = palmY1;
            leftHandPos.velocity = velocity1;
        } else {
            rightHandPos.x = palmX1;
            rightHandPos.y = palmY1;
            rightHandPos.velocity = velocity1;
        }

        // 处理第二只手（如果存在）
        if (handCount >= 2) {
            const lm2 = results.multiHandLandmarks[1];
            const handedness2 = results.multiHandedness[1].label;

            const palmX2 = (lm2[0].x + lm2[12].x) / 2;
            const palmY2 = (lm2[0].y + lm2[12].y) / 2;

            const velocity2 = dist(palmX2, palmY2, rightHandPos.prevX, rightHandPos.prevY);
            rightHandPos.prevX = palmX2;
            rightHandPos.prevY = palmY2;

            handDistance2 = dist(lm2[4].x, lm2[4].y, lm2[8].x, lm2[8].y);

            if (handedness2 === "Right") {
                rightHandPos.x = palmX2;
                rightHandPos.y = palmY2;
                rightHandPos.velocity = velocity2;
            } else {
                leftHandPos.x = palmX2;
                leftHandPos.y = palmY2;
                leftHandPos.velocity = velocity2;
            }

            // 检测鼓掌
            detectClap(palmX1, palmY1, palmX2, palmY2);

            // 计算平均手指距离用于音量控制
            const avgFingerDistance = (handDistance + handDistance2) / 2;
            const volume = map(avgFingerDistance, 0.05, 0.3, -40, 5);

            // 如果不在爆破效果中，正常控制音量
            if (!isBurstActive) {
                Tone.Destination.volume.rampTo(volume, 0.1);
            }

            document.getElementById('status').innerText = `双手模式 - 音量: ${volume.toFixed(1)}dB`;
        } else {
            // 单手模式 - 手指距离控制音量
            const volume = map(handDistance, 0.05, 0.3, -40, 5);
            if (!isBurstActive) {
                Tone.Destination.volume.rampTo(volume, 0.1);
            }
            document.getElementById('status').innerText = `单手模式 - 音量: ${volume.toFixed(1)}dB`;
        }
    } else {
        document.getElementById('status').innerText = "未检测到手势";
    }

    // 减少冷却时间
    if (clapCooldown > 0) clapCooldown--;
}

// 鼓掌检测函数
function detectClap(x1, y1, x2, y2) {
    // 计算当前双手之间的距离
    const currentDistance = dist(x1, y1, x2, y2);

    // 鼓掌检测逻辑：
    // 1. 上次距离远 (>0.3)
    // 2. 当前距离近 (<0.15)
    // 3. 不在冷却期
    // 4. 双手都有向中心的速度（相向运动）
    if (lastHandDistance > 0.3 && currentDistance < 0.15 && clapCooldown === 0) {
        // 检测到鼓掌！
        triggerClapEffect();
        clapCooldown = 30; // 30帧冷却时间（约0.5秒）
    }

    lastHandDistance = currentDistance;
}

// 更新 3D 镜面倾斜效果 - 嵌入式镜面视差
function updateMirrorTilt(anchor) {
    // 将 0-1 的坐标转换为 -15 到 15 度的旋转角
    mirrorTilt.targetX = (anchor.y - 0.5) * 30;
    mirrorTilt.targetY = (anchor.x - 0.5) * -30;

    // 平滑插值更新
    mirrorTilt.x += (mirrorTilt.targetX - mirrorTilt.x) * 0.1;
    mirrorTilt.y += (mirrorTilt.targetY - mirrorTilt.y) * 0.1;

    // 应用到 canvas 元素
    const canvas = document.querySelector('canvas');
    if (canvas) {
        canvas.style.transform = `perspective(1000px) rotateX(${mirrorTilt.x}deg) rotateY(${mirrorTilt.y}deg)`;
    }
}

// 触发鼓掌效果
function triggerClapEffect() {
    console.log("鼓掌检测！触发音量爆破！");

    // 1. 音量爆破效果
    isBurstActive = true;

    // 瞬间提升音量到最大
    Tone.Destination.volume.rampTo(10, 0.05);

    // 触发特殊音效
    if (currentStyle === 'techno') {
        // Techno: 爆炸音效
        synth.triggerAttackRelease("C2", "8n");
        setTimeout(() => synth.triggerAttackRelease("C1", "4n"), 50);
    } else if (currentStyle === 'zen') {
        // Zen: 铃声效果
        synth.triggerAttackRelease("C5", "2n");
        synth.triggerAttackRelease("G5", "2n");
    } else if (currentStyle === 'retro') {
        // Retro: 金币音效
        synth.triggerAttackRelease("E5", "16n");
        setTimeout(() => synth.triggerAttackRelease("G5", "16n"), 30);
        setTimeout(() => synth.triggerAttackRelease("C6", "16n"), 60);
    }

    // 添加大量粒子爆炸效果
    const burstCount = 50;
    for (let i = 0; i < burstCount; i++) {
        particles.push(new Particle(100, undefined, undefined, Math.random() > 0.5));
    }

    // 添加多个波纹
    for (let i = 0; i < 5; i++) {
        setTimeout(() => {
            ripples.push(new Ripple(100, 0.5, 0.5));
        }, i * 50);
    }

    // 音量爆破后恢复正常
    setTimeout(() => {
        isBurstActive = false;
        // 音量会由 onResults 中的正常逻辑接管
    }, 300);
}

// 根据双手挥动触发音效（已弃用，保留以防需要）
function triggerHandEffects(vel1, vel2, dist1, dist2) {
    const avgVelocity = (vel1 + vel2) / 2;

    // 双手同时快速挥动 - 触发和弦
    if (avgVelocity > 0.15) {
        if (currentStyle === 'techno') {
            // Techno: 快速琶音
            const chords = [["C3", "D#3", "G3"], ["D#3", "F3", "A#3"], ["F3", "G3", "C4"]];
            const chord = chords[Math.floor(Math.random() * chords.length)];
            chord.forEach(note => {
                synth.triggerAttackRelease(note, "16n");
            });
        } else if (currentStyle === 'zen') {
            // Zen: 和谐和弦
            const chords = [["C3", "E3", "G3", "C4"], ["D3", "G3", "A3", "D4"], ["E3", "G3", "B3", "E4"]];
            const chord = chords[Math.floor(Math.random() * chords.length)];
            chord.forEach(note => {
                synth.triggerAttackRelease(note, "2n");
            });
        } else if (currentStyle === 'retro') {
            // Retro: 游戏音效
            synth.triggerAttackRelease("C5", "32n");
            setTimeout(() => synth.triggerAttackRelease("E5", "32n"), 50);
            setTimeout(() => synth.triggerAttackRelease("G5", "32n"), 100);
        }
    }

    // 一只手快速挥动 - 单音装饰
    if (Math.abs(vel1 - vel2) > 0.1) {
        const fastHand = vel1 > vel2 ? dist1 : dist2;
        const note = map(fastHand, 0, 0.5, 60, 84); // 映射到 MIDI 音高
        if (synth2) {
            synth2.triggerAttackRelease(Tone.Frequency(note, "midi").toNote(), "8n");
        }
    }
}

// 2. p5.js 视觉与交互逻辑
function setup() {
    createCanvas(windowWidth, windowHeight);

    // 初始化音频 - 主音轨
    fft = new Tone.FFT(64);
    synth = new Tone.PolySynth(Tone.Synth).connect(fft).toDestination();

    // 初始化第二音轨（用于装饰音和效果）
    synth2 = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: "triangle" },
        envelope: { attack: 0.01, decay: 0.1, sustain: 0.1, release: 0.1 }
    }).toDestination();
    synth2.volume.value = -10; // 稍微降低第二音轨音量

    // 绑定开始按钮事件
    document.getElementById('start-btn').addEventListener('click', async () => {
        await Tone.start();
        startMusic("C3");
        document.getElementById('start-btn').innerText = "开始 Now";
    });

    // 绑定 UI 面板最小化/展开事件
    const uiLayer = document.getElementById('ui-layer');
    const minimizeBtn = document.getElementById('minimize-ui');
    const expandBtn = document.getElementById('expand-ui');

    // 切换函数：根据当前状态决定是收起还是展开
    function toggleUI() {
        if (uiLayer.classList.contains('minimized')) {
            // 当前是收起状态，展开
            uiLayer.classList.remove('minimized');
            minimizeBtn.innerHTML = '«'; // 左箭头表示收起
            expandBtn.style.display = 'none';
        } else {
            // 当前是展开状态，收起
            uiLayer.classList.add('minimized');
            minimizeBtn.innerHTML = '»'; // 右箭头表示展开
            expandBtn.style.display = 'flex';
        }
    }

    // 收起按钮点击
    minimizeBtn.addEventListener('click', toggleUI);

    // 独立的展开按钮点击
    expandBtn.addEventListener('click', toggleUI);

    // 绑定风格切换按钮事件
    document.querySelectorAll('.style-btn').forEach(btn => {
        btn.addEventListener('click', async () => {
            await Tone.start();
            const style = btn.getAttribute('data-style');
            changeStyle(style);

            // 更新按钮状态 - Apple 风格
            document.querySelectorAll('.style-btn').forEach(b => {
                b.style.background = 'rgba(255, 255, 255, 0.8)';
                b.style.borderColor = 'rgba(0, 0, 0, 0.08)';
                b.style.color = '#1D1D1F';
                b.style.opacity = '0.7';
            });
            btn.style.background = 'rgba(0, 122, 255, 0.15)';
            btn.style.borderColor = 'rgba(0, 122, 255, 0.5)';
            btn.style.color = '#007AFF';
            btn.style.opacity = '1';
        });
    });

    // 初始化 Strudel 面板事件
    initStrudelPanel();

    // 初始化摄像头（最后执行）
    setupMediaPipe().catch(err => {
        console.error("Setup error:", err);
    });

    // 初始化技术原野粒子系统
    for (let i = 0; i < NUM_PARTICLES; i++) {
        wildernessParticles.push(new WildernessParticle());
    }
}

// Strudel 面板初始化
function initStrudelPanel() {
    const panel = document.getElementById('strudel-panel');
    const toggleBtn = document.getElementById('toggle-strudel');
    const closeBtn = document.getElementById('close-strudel');
    const runBtn = document.getElementById('run-strudel');
    const stopBtn = document.getElementById('stop-strudel');
    const codeEditor = document.getElementById('strudel-code');
    const outputDiv = document.getElementById('strudel-output');

    // 切换面板显示/隐藏
    toggleBtn.addEventListener('click', () => {
        if (panel.style.display === 'none') {
            panel.style.display = 'flex';
            // 打开面板时，根据当前时态加载对应的示例代码
            loadStyleSpecificExample(currentStyle);
        } else {
            panel.style.display = 'none';
        }
    });

    // 关闭面板
    closeBtn.addEventListener('click', () => {
        panel.style.display = 'none';
    });

    // Ctrl+Enter 运行代码
    codeEditor.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 'Enter') {
            e.preventDefault();
            runStrudelCode();
        }
    });

    // 运行按钮
    runBtn.addEventListener('click', runStrudelCode);

    // 停止按钮
    stopBtn.addEventListener('click', stopStrudelCode);

    // 示例按钮 - 点击模板直接运行 Craft 编译
    document.querySelectorAll('.example-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const exampleType = btn.getAttribute('data-example');

            // 加载并运行选中的模板
            loadAndRunMutationExample(exampleType);
        });
    });
}

// ========================================
// Craft Music - 时态异变声响系统
// ========================================

// 根据当前时态加载对应的初始示例
function loadStyleSpecificExample(style) {
    const styleExamples = {
        'techno': `// Departure 时空异变 - 破碎加速
// 在未来出发的时态中编译新的声响碎片
// 保持尖锐的锯齿波纹理，但重组节奏模式

let counter = 0;
const mutantLoop = new Tone.Loop((time) => {
  // 异变音序：不规则的间隔
  const pattern = [0, 2, 4, 6, 3, 1, 5, 7];
  const baseNotes = ['C2', 'D#2', 'F2', 'G2', 'A#2'];

  // 随机跳跃的音符
  const note = baseNotes[pattern[counter % pattern.length] % baseNotes.length];
  const duration = Math.random() > 0.7 ? '16n' : '8n';

  synth.triggerAttackRelease(note, duration, time);

  // 偶尔叠加高频泛音
  if (Math.random() > 0.8) {
    synth.triggerAttackRelease(note.replace('2', '5'), '32n', time);
  }

  counter++;
}, '8n').start(0);

Tone.Transport.start();
return mutantLoop;`,

        'zen': `// Transit 时空异变 - 流动延展
// 在穿越中的时态里编译新的声响流体
// 保持柔和的正弦波，但延伸时间和声场

// 调整合成器为更深的延展
synth.set({
  oscillator: { type: 'sine' },
  envelope: {
    attack: 1.5,    // 更长的攻击时间
    decay: 0.5,
    sustain: 0.6,
    release: 4      // 极长的释放，产生空间感
  }
});

const transitLoop = new Tone.Loop((time) => {
  // 五声音阶的流动变奏
  const scales = {
    'pentatonic': ['C3', 'D3', 'E3', 'G3', 'A3', 'C4'],
    'harmonic': ['C3', 'E3', 'G3', 'B3', 'C4'],
    'mystical': ['C3', 'D#3', 'F#3', 'A3', 'C4']
  };

  // 随机切换音阶
  const currentScale = scales[Object.keys(scales)[Math.floor(Math.random() * 3)]];
  const note = currentScale[Math.floor(Math.random() * currentScale.length)];

  // 极长的音符，创造穿越的连续感
  synth.triggerAttackRelease(note, '1n', time);

  // 添加回声效果的泛音
  setTimeout(() => {
    synth.triggerAttackRelease(note.replace('3', '4'), '2n', Tone.Transport.seconds());
  }, 500);

}, '4n').start(0);

Tone.Transport.start();
return transitLoop;`,

        'retro': `// Arrival 时空异变 - 稳定重组
// 在抵达的时态中编译新的声响秩序
// 保持稳定的方波，但重排列组合逻辑

// 设置为更有力的抵达感音色
synth.set({
  oscillator: { type: 'square' },
  envelope: {
    attack: 0.01,
    decay: 0.2,
    sustain: 0.4,
    release: 0.4
  }
});

// 序列化计数器
let sequence = [0, 0, 1, 0, 2, 0, 1, 3]; // 经典的节奏序列
let seqIndex = 0;

const arrivalLoop = new Tone.Loop((time) => {
  // 基础旋律
  const baseMelody = ['E4', 'E4', 'E4', 'C4', 'E4', 'G4', 'G3'];
  const variation = ['G4', 'A4', 'G4', 'E4', 'C4', 'D4', 'E4'];

  // 根据序列选择主旋律或变奏
  const step = sequence[seqIndex % sequence.length];
  const note = step === 0 ? baseMelody[seqIndex % baseMelody.length]
                            : variation[seqIndex % variation.length];

  synth.triggerAttackRelease(note, '8n', time);

  // 每拍添加低音支撑
  if (seqIndex % 2 === 0) {
    synth.triggerAttackRelease('C2', '4n', time);
  }

  seqIndex++;

}, '8n').start(0);

Tone.Transport.start();
return arrivalLoop;`
    };

    const codeEditor = document.getElementById('strudel-code');
    codeEditor.value = styleExamples[style] || styleExamples['techno'];
}

// 加载特定类型的异变示例
function loadMutationExample(type) {
    const mutationExamples = {
        'basic': `// 基础异变 - 在当前时态下的简单重组
// 适用于所有时态的基础变异框架

let counter = 0;
const mutantLoop = new Tone.Loop((time) => {
  // 简单的4音符循环
  const notes = ['C3', 'E3', 'G3', 'C4'];
  const note = notes[counter % notes.length];

  synth.triggerAttackRelease(note, '8n', time);
  counter++;
}, '8n').start(0);

Tone.Transport.start();
return mutantLoop;`,

        'techno': `// 异变：碎片化爆破
// 将 Departure 时态破碎化，增加随机爆破

// 设置更激进的音色
synth.set({
  oscillator: { type: 'sawtooth' },
  envelope: { attack: 0.001, decay: 0.05, sustain: 0.1, release: 0.1 }
});

const glitchLoop = new Tone.Loop((time) => {
  // 不规则的爆破模式
  if (Math.random() > 0.3) {
    const notes = ['C2', 'D#2', 'F2', 'G2', 'C3'];
    synth.triggerAttackRelease(
      notes[Math.floor(Math.random() * notes.length)],
      '32n',
      time
    );
  }

  // 快速连击
  if (Math.random() > 0.8) {
    for(let i = 0; i < 3; i++) {
      synth.triggerAttackRelease('C5', '64n', time + i * 0.05);
    }
  }
}, '8n').start(0);

Tone.Transport.start();
return glitchLoop;`,

        'ambient': `// 异变：空间延展
// 将 Transit 时态的空间感进一步延伸

synth.set({
  oscillator: { type: 'sine' },
  envelope: { attack: 3, decay: 2, sustain: 0.7, release: 5 }
});

const deepLoop = new Tone.Loop((time) => {
  // 极低频的呼吸音
  const droneNotes = ['C2', 'G2', 'C3'];
  droneNotes.forEach((note, i) => {
    setTimeout(() => {
      synth.triggerAttackRelease(note, '4n', time);
    }, i * 1000);
  });
}, '2n').start(0);

Tone.Transport.start();
return deepLoop;`,

        'melody': `// 异变：旋律变奏
// 在任意时态下生成新的旋律线条

const melodicLoop = new Tone.Loop((time) => {
  // 小调五声
  const scale = ['A3', 'C4', 'D4', 'E4', 'G4', 'A4'];

  // 3个音符的琶音
  for(let i = 0; i < 3; i++) {
    const note = scale[Math.floor(Math.random() * scale.length)];
    synth.triggerAttackRelease(note, '8n', time + i * 0.1);
  }
}, '4n').start(0);

Tone.Transport.start();
return melodicLoop;`,

        'drum': `// 异变：节奏重排
// 在当前时态下重构节奏模式

const drumLoop = new Tone.Loop((time) => {
  // 复杂的交叉节奏
  const pattern = [1, 0, 1, 1, 0, 1, 0, 0];

  if (pattern[Math.floor(time * 8) % 8]) {
    synth.triggerAttackRelease('C2', '16n', time); // Kick
  }

  // Off-beat snare
  if ((Math.floor(time * 8) % 8) === 2 || (Math.floor(time * 8) % 8) === 6) {
    synth.triggerAttackRelease('E3', '16n', time); // Snare
  }
}, '8n').start(0);

Tone.Transport.start();
return drumLoop;`
    };

    const codeEditor = document.getElementById('strudel-code');
    codeEditor.value = mutationExamples[type] || mutationExamples['basic'];
}

// 加载并运行异变示例 - 在当前时态基础上叠加
async function loadAndRunMutationExample(type) {
    const mutationExamples = {
        'bass': `// 底音 Bass Layer - 深厚低音层
// 为音乐提供节奏和和声基础

synth.set({
  oscillator: { type: 'sawtooth' },
  envelope: { attack: 0.05, decay: 0.3, sustain: 0.4, release: 0.5 }
});

const bassLoop = new Tone.Loop((time) => {
  // 低音行：C2 - F2 - G2 - C2 循环
  const bassLine = ['C2', 'F2', 'G2', 'C2'];
  const note = bassLine[Math.floor(time * 2) % bassLine.length];
  synth.triggerAttackRelease(note, '4n', time);

  // 每4拍加重低音
  if (Math.floor(time * 4) % 4 === 0) {
    synth.triggerAttackRelease('C1', '2n', time);
  }
}, '4n').start(0);
return bassLoop;`,

        'drums': `// 鼓机 Drums - 节奏引擎
// 模拟底鼓、军鼓和打击乐

synth.set({
  oscillator: { type: 'square' },
  envelope: { attack: 0.001, decay: 0.1, sustain: 0.1, release: 0.1 }
});

const drumLoop = new Tone.Loop((time) => {
  // 8步鼓机模式：1 = 击打，0 = 休止
  const kickPattern = [1, 0, 0, 1, 0, 0, 1, 0];
  const snarePattern = [0, 0, 1, 0, 0, 1, 0, 0];

  const step = Math.floor(time * 8) % 8;

  // 底鼓 (低频)
  if (kickPattern[step]) {
    synth.triggerAttackRelease('C1', '16n', time);
  }

  // 军鼓 (中高频)
  if (snarePattern[step]) {
    synth.triggerAttackRelease('G3', '16n', time + 0.05);
  }
}, '8n').start(0);
return drumLoop;`,

        'hihat': `// 镲片 Hi-Hat - 高频节奏层
// 快速重复的镲片模式

synth.set({
  oscillator: { type: 'triangle' },
  envelope: { attack: 0.001, decay: 0.05, sustain: 0.01, release: 0.05 }
});

const hihatLoop = new Tone.Loop((time) => {
  // 镲片模式：8分音符和16分音符混合
  const pattern = [1, 1, 0, 1, 1, 0, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0];
  const step = Math.floor(time * 16) % 16;

  if (pattern[step]) {
    // 使用高频制造镲片效果
    synth.triggerAttackRelease('C6', '32n', time);
  }
}, '16n').start(0);
return hihatLoop;`,

        'melody': `// 旋律 Melody - 旋律线层
// 五声音阶的即兴旋律

synth.set({
  oscillator: { type: 'sine' },
  envelope: { attack: 0.1, decay: 0.2, sustain: 0.3, release: 0.5 }
});

const melodyLoop = new Tone.Loop((time) => {
  // C大调五声音阶
  const scale = ['C4', 'D4', 'E4', 'G4', 'A4', 'C5'];

  // 随机旋律生成
  if (Math.random() > 0.3) {
    const note = scale[Math.floor(Math.random() * scale.length)];
    const duration = Math.random() > 0.5 ? '8n' : '16n';
    synth.triggerAttackRelease(note, duration, time);
  }

  // 偶尔添加双音
  if (Math.random() > 0.85) {
    const note1 = scale[Math.floor(Math.random() * scale.length)];
    const note2 = scale[Math.floor(Math.random() * scale.length)];
    synth.triggerAttackRelease(note1, '8n', time);
    synth.triggerAttackRelease(note2, '8n', time + 0.1);
  }
}, '8n').start(0);
return melodyLoop;`,

        'effects': `// 效果器 FX - 特效和纹理
// 音效和氛围层

synth.set({
  oscillator: { type: 'sawtooth' },
  envelope: { attack: 2, decay: 1, sustain: 0.5, release: 3 }
});

const fxLoop = new Tone.Loop((time) => {
  // 随机音效和纹理
  if (Math.random() > 0.7) {
    // 高频闪烁音效
    const fxNotes = ['E5', 'G5', 'A5', 'C6'];
    const note = fxNotes[Math.floor(Math.random() * fxNotes.length)];
    synth.triggerAttackRelease(note, '64n', time);
  }

  // 长音氛围
  if (Math.random() > 0.9) {
    const droneNotes = ['C3', 'E3', 'G3'];
    const note = droneNotes[Math.floor(Math.random() * droneNotes.length)];
    synth.triggerAttackRelease(note, '2n', time);
  }
}, '4n').start(0);
return fxLoop;`
    };

    // 将代码加载到编辑器
    const codeEditor = document.getElementById('strudel-code');
    const code = mutationExamples[type] || mutationExamples['bass'];
    codeEditor.value = code;

    // 直接执行代码
    await executeStrudelCode(code);
}

// 执行 Strudel 代码的核心函数
async function executeStrudelCode(code) {
    const outputDiv = document.getElementById('strudel-output');

    try {
        outputDiv.innerHTML = '<div style="color: #00ff88;">▶ Craft Music...</div>';
        outputDiv.className = 'strudel-output';

        // 停止之前的异变循环
        if (strudelPattern) {
            try {
                strudelPattern.dispose();
            } catch (e) {}
            strudelPattern = null;
        }

        // 启动音频上下文
        await Tone.start();

        // 创建简化的执行环境 - 直接提供必要的对象
        const sandbox = {
            synth: synth,
            synth2: synth2,
            Tone: Tone,
            console: {
                log: (...args) => console.log('[Craft]', ...args),
                error: (...args) => console.error('[Craft]', ...args),
                warn: (...args) => console.warn('[Craft]', ...args)
            },
            Math: Math,
            Date: Date,
            Array: Array,
            Object: Object,
            String: String,
            Number: Number,
            setTimeout: setTimeout,
            setInterval: setInterval,
            clearTimeout: clearTimeout,
            clearInterval: clearInterval
        };

        // 提取所有可用的变量名和值
        const keys = Object.keys(sandbox);
        const values = Object.values(sandbox);

        // 创建执行函数，将所有沙盒对象作为参数传入
        const executeFunc = new Function(...keys, `"use strict";\n${code}`);

        // 执行代码并传入参数
        const result = executeFunc(...values);

        // 如果返回了 Loop 对象，保存它以便后续停止
        if (result && result instanceof Tone.Loop) {
            strudelPattern = result;
        }

        outputDiv.innerHTML = '<div style="color: #00ff88;">✓ 现实编译成功！异变声响已启动</div>';
        outputDiv.className = 'strudel-output success';

    } catch (error) {
        outputDiv.innerHTML = `<div style="color: #ff4444;">❌ 编译错误: ${error.message}</div>`;
        outputDiv.className = 'strudel-output error';
        console.error('现实编译错误:', error);
    }
}

// 运行用户代码 - Craft Music（从编辑器运行）
async function runStrudelCode() {
    const code = document.getElementById('strudel-code').value;
    await executeStrudelCode(code);
}

// 停止用户代码
function stopStrudelCode() {
    try {
        if (strudelPattern) {
            strudelPattern.dispose();
            strudelPattern = null;
        }

        // 停止所有 Transport
        Tone.Transport.stop();

        document.getElementById('strudel-output').innerHTML = '<div style="color: #ffa500;">⏹ 已停止</div>';
    } catch (e) {
        console.error('停止错误:', e);
    }
}

function draw() {
    // --- 叙事核心：推开镜像，逃逸重力 ---

    // 1. 深邃虚空背景（始终存在）
    background(5, 5, 8, 30); // 更深的黑色背景

    // 2. 渲染偏斜粒子（始终在最底层）
    drawWildernessParticles();

    // --- 交互逻辑：推开镜像 ---
    // 计算推开的力度 (0 = 没推, 1 = 完全推开)
    let pushForce = constrain(map(handDistance, 0.1, 0.35, 0, 1), 0, 1);

    // 镜像的透明度：推得越用力，镜像越透明（逃逸现实）
    let mirrorAlpha = 1.0 - pushForce;

    // 获取音频能量
    let spectrum = fft.getValue();
    let avgEnergy = spectrum.reduce((a, b) => a + b, 0) / 64;
    let visualLevel = map(avgEnergy, -100, -30, 0, 100);

    translate(width / 2, height / 2);

    // --- 渲染镜像视觉效果（根据当前风格）---
    // 调用当前风格对应的视觉函数
    if (typeof drawMirrorVisuals === 'function') {
        drawMirrorVisuals(spectrum, visualLevel, mirrorAlpha);
    } else {
        // 默认的三层圆环（如果没有定义 drawMirrorVisuals）
        if (mirrorAlpha > 0.01) {
            push();
            let instability = 1 + pushForce * 3;

            // 外层光环
            let outerAlpha = (100 + visualLevel) * mirrorAlpha;
            if (outerAlpha > 5) {
                stroke(165, 180, 252, outerAlpha);
                strokeWeight(2 * mirrorAlpha);
                noFill();
                beginShape();
                for (let i = 0; i < 64; i++) {
                    let angle = map(i, 0, 64, 0, TWO_PI);
                    let amp = map(spectrum[i], -100, -30, 0, 100 * instability);
                    let r = 250 + amp + visualLevel * 0.5;
                    vertex(r * cos(angle), r * sin(angle));
                }
                endShape(CLOSE);
            }

            // 中层回环
            let midAlpha = (150 + visualLevel) * mirrorAlpha;
            if (midAlpha > 5) {
                stroke(192, 192, 192, midAlpha);
                strokeWeight(3 * mirrorAlpha);
                noFill();
                beginShape();
                for (let i = 0; i < 64; i++) {
                    let angle = map(i, 0, 64, 0, TWO_PI);
                    let amp = map(spectrum[i], -100, -30, 0, 80 * instability);
                    let r = 180 + amp + visualLevel * 0.3;
                    vertex(r * cos(angle), r * sin(angle));
                }
                endShape(CLOSE);
            }

            // 内层核心
            let innerAlpha = (180 + visualLevel) * mirrorAlpha;
            if (innerAlpha > 5) {
                stroke(44, 62, 80, innerAlpha);
                strokeWeight(4 * mirrorAlpha);
                noFill();
                beginShape();
                for (let i = 0; i < 64; i++) {
                    let angle = map(i, 0, 64, 0, TWO_PI);
                    let amp = map(spectrum[i], -100, -30, 0, 60 * instability);
                    let r = 120 + amp + visualLevel * 0.2;
                    vertex(r * cos(angle), r * sin(angle));
                }
                endShape(CLOSE);
            }

            pop();
        }
    }

    // --- 特效2：双手位置指示器 ---
    drawHandIndicators();

    // --- 特效3：闪光粒子 ---
    // 第一只手触发粒子
    if (handDistance > 0.15) {
        for (let i = 0; i < 2; i++) {
            particles.push(new Particle(visualLevel, leftHandPos.x, leftHandPos.y));
        }
    }
    // 第二只手触发粒子（不同颜色）
    if (handDistance2 > 0.15) {
        for (let i = 0; i < 2; i++) {
            particles.push(new Particle(visualLevel, rightHandPos.x, rightHandPos.y, true));
        }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
        particles[i].update();
        particles[i].show();
        if (particles[i].alpha <= 0) particles.splice(i, 1);
    }

    // --- 特效4：波纹交互 (Ripples) ---
    // 当手指猛然张开时触发波纹
    if (handDistance > 0.25 && frameCount % 10 === 0) {
        ripples.push(new Ripple(visualLevel, leftHandPos.x, leftHandPos.y));
    }
    if (handDistance2 > 0.25 && frameCount % 10 === 0) {
        ripples.push(new Ripple(visualLevel, rightHandPos.x, rightHandPos.y));
    }
    for (let i = ripples.length - 1; i >= 0; i--) {
        ripples[i].update();
        ripples[i].show();
        if (ripples[i].alpha <= 0) ripples.splice(i, 1);
    }

    // --- 特效5：鼓掌爆破效果指示 - 逃逸爆发 ---
    if (isBurstActive) {
        noFill();
        stroke(165, 180, 252, 150); // Fuite Blue - 逃逸蓝
        strokeWeight(5);
        ellipse(0, 0, 400 + random(-50, 50), 400 + random(-50, 50));

        fill(165, 180, 252, 200);
        noStroke();
        textSize(32);
        textAlign(CENTER, CENTER);
        text("CLAP!", 0, 0);
    }
}

// 绘制双手位置指示器 - 发光光球效果
function drawHandIndicators() {
    push();

    // 将归一化的坐标映射到画布
    let leftX = map(leftHandPos.x, 1, 0, -width/2, width/2);
    let leftY = map(leftHandPos.y, 0, 1, -height/2, height/2);
    let rightX = map(rightHandPos.x, 1, 0, -width/2, width/2);
    let rightY = map(rightHandPos.y, 0, 1, -height/2, height/2);

    // 左手光球（纯白色）
    if (leftHandPos.x !== 0) {
        let baseSize = 20 + leftHandPos.velocity * 300;
        let pulse = sin(frameCount * 0.1) * 5;

        // 使用 ADD blend mode 创建发光效果
        blendMode(ADD);

        // 外层光晕 - 最淡但范围最大
        noStroke();
        fill(255, 255, 255, 30);
        ellipse(leftX, leftY, baseSize * 4 + pulse);

        // 中层光晕
        fill(255, 255, 255, 60);
        ellipse(leftX, leftY, baseSize * 2.5 + pulse * 0.7);

        // 内层光晕 - 更亮
        fill(255, 255, 255, 120);
        ellipse(leftX, leftY, baseSize * 1.5 + pulse * 0.5);

        // 核心光球 - 最亮
        fill(255, 255, 255, 255);
        ellipse(leftX, leftY, baseSize + pulse * 0.3);

        // 恢复正常 blend mode
        blendMode(BLEND);

        // 标签
        fill(255, 255, 255, 180);
        noStroke();
        textSize(10);
        textAlign(CENTER);
        text("L", leftX, leftY - baseSize - 15);
    }

    // 右手光球（电气紫罗兰色）
    if (rightHandPos.x !== 0) {
        let baseSize = 20 + rightHandPos.velocity * 300;
        let pulse = sin(frameCount * 0.1) * 5;

        // 使用 ADD blend mode 创建发光效果
        blendMode(ADD);

        // 外层光晕 - 最淡但范围最大
        noStroke();
        fill(138, 43, 226, 25);
        ellipse(rightX, rightY, baseSize * 4 + pulse);

        // 中层光晕
        fill(156, 80, 255, 50);
        ellipse(rightX, rightY, baseSize * 2.5 + pulse * 0.7);

        // 内层光晕 - 更亮
        fill(174, 110, 255, 100);
        ellipse(rightX, rightY, baseSize * 1.5 + pulse * 0.5);

        // 核心光球 - 最亮
        fill(200, 150, 255, 255);
        ellipse(rightX, rightY, baseSize + pulse * 0.3);

        // 恢复正常 blend mode
        blendMode(BLEND);

        // 标签
        fill(138, 43, 226, 180);
        noStroke();
        textSize(10);
        textAlign(CENTER);
        text("R", rightX, rightY - baseSize - 15);
    }

    pop();
}

// 绘制镜面 UI - 已隐藏所有UI元素
function drawMirrorUI() {
    push();

    // 外框呼吸灯 - 已隐藏
    // let pulseAlpha = 150 + sin(frameCount * 0.05) * 50;
    // stroke(165, 180, 252, pulseAlpha);
    // strokeWeight(1);
    // noFill();
    // rect(0, 0, width - 40, height - 40, 15);

    // 四个角落的精密刻度 - 已隐藏
    // stroke(192, 192, 192, 100);
    // strokeWeight(1);
    // let tickCount = 10;
    // 左上角刻度
    // for (let i = 0; i < tickCount; i++) {
    //     let t = map(i, 0, tickCount - 1, 0, 1);
    //     let x1 = -width/2 + 40 + t * 20;
    //     let y1 = -height/2 + 50;
    //     let x2 = -width/2 + 40 + t * 20;
    //     let y2 = -height/2 + 50 + (i % 3 === 0 ? 15 : 8);
    //     line(x1, y1, x2, y2);
    // }
    // 右上角刻度 (镜像)
    // for (let i = 0; i < tickCount; i++) {
    //     let t = map(i, 0, tickCount - 1, 0, 1);
    //     let x1 = width/2 - 40 - t * 20;
    //     let y1 = -height/2 + 50;
    //     let x2 = width/2 - 40 - t * 20;
    //     let y2 = -height/2 + 50 + (i % 3 === 0 ? 15 : 8);
    //     line(x1, y1, x2, y2);
    // }
    // 左下角刻度
    // for (let i = 0; i < tickCount; i++) {
    //     let t = map(i, 0, tickCount - 1, 0, 1);
    //     let x1 = -width/2 + 40 + t * 20;
    //     let y1 = height/2 - 50;
    //     let x2 = -width/2 + 40 + t * 20;
    //     let y2 = height/2 - 50 - (i % 3 === 0 ? 15 : 8);
    //     line(x1, y1, x2, y2);
    // }
    // 右下角刻度 (镜像)
    // for (let i = 0; i < tickCount; i++) {
    //     let t = map(i, 0, tickCount - 1, 0, 1);
    //     let x1 = width/2 - 40 - t * 20;
    //     let y1 = height/2 - 50;
    //     let x2 = width/2 - 40 - t * 20;
    //     let y2 = height/2 - 50 - (i % 3 === 0 ? 15 : 8);
    //     line(x1, y1, x2, y2);
    // }

    // 中心十字准星 - 已隐藏
    // stroke(165, 180, 252, 80);
    // strokeWeight(1);
    // let crossSize = 30;
    // line(-crossSize, 0, crossSize, 0);
    // line(0, -crossSize, 0, crossSize);

    // 弧形刻度环 - 已隐藏
    // noFill();
    // stroke(192, 192, 192, 60);
    // strokeWeight(1);
    // for (let r = 200; r < 400; r += 50) {
    //     ellipse(0, 0, r, r);
    // }

    pop();
}

// 色散效果 - Chromatic Aberration for Post-Human aesthetic
function applyPostHumanFilter(intensity) {
    if (intensity > 0.2) {
        push();
        let offset = map(intensity, 0.2, 0.5, 0, 10);

        // 注意：这是在视觉特效层面模拟色散
        // 实际色散会需要着色器或更复杂的图像处理
        blendMode(ADD);

        // 红色偏移
        noStroke();
        fill(255, 50, 50, 30);
        ellipse(-offset, -offset, width + 100, height + 100);

        // 青色偏移
        fill(50, 255, 255, 30);
        ellipse(offset, offset, width + 100, height + 100);

        pop();
    }
}

// 液态银色回环 - 2D 多层版本
function drawSilverLoop(spectrum, visualLevel) {
    push();

    // 多层同心圆环 - 模拟液态金属流动
    noFill();

    // 外层光环 - Fuite Blue (逃逸蓝)
    stroke(165, 180, 252, 100 + visualLevel);
    strokeWeight(2);
    beginShape();
    for (let i = 0; i < 64; i++) {
        let angle = map(i, 0, 64, 0, TWO_PI);
        let amp = map(spectrum[i], -100, -30, 0, 100);
        let r = 250 + amp + visualLevel * 0.5;
        let x = r * cos(angle);
        let y = r * sin(angle);
        vertex(x, y);
    }
    endShape(CLOSE);

    // 中层回环 - Media Silver (媒介银)
    stroke(192, 192, 192, 150 + visualLevel);
    strokeWeight(3);
    beginShape();
    for (let i = 0; i < 64; i++) {
        let angle = map(i, 0, 64, 0, TWO_PI);
        let amp = map(spectrum[i], -100, -30, 0, 80);
        let r = 180 + amp + visualLevel * 0.3;
        let x = r * cos(angle);
        let y = r * sin(angle);
        vertex(x, y);
    }
    endShape(CLOSE);

    // 内层核心 - Void Deep (深邃虚空)
    stroke(44, 62, 80, 180 + visualLevel);
    strokeWeight(4);
    beginShape();
    for (let i = 0; i < 64; i++) {
        let angle = map(i, 0, 64, 0, TWO_PI);
        let amp = map(spectrum[i], -100, -30, 0, 60);
        let r = 120 + amp + visualLevel * 0.2;
        let x = r * cos(angle);
        let y = r * sin(angle);
        vertex(x, y);
    }
    endShape(CLOSE);

    pop();
}

// 粒子类 - 使用新色板
class Particle {
    constructor(level, handX, handY, isSecondHand = false) {
        // 将手的位置映射到画布坐标
        let originX = handX !== undefined ? map(handX, 1, 0, -width/2, width/2) : 0;
        let originY = handY !== undefined ? map(handY, 0, 1, -height/2, height/2) : 0;

        // 如果没有指定位置，从中心随机发散
        if (handX === undefined) {
            this.pos = p5.Vector.random2D().mult(random(100, 200));
        } else {
            // 从手的位置发散
            let angle = random(TWO_PI);
            let radius = random(20, 50);
            this.pos = createVector(originX + cos(angle) * radius, originY + sin(angle) * radius);
        }

        this.vel = this.pos.copy().sub(originX, originY).normalize().mult(random(1, 5));
        this.alpha = 255;

        // 根据是否是第二只手设置不同颜色
        if (isSecondHand) {
            this.color = color(165, 180, 252, 255); // Fuite Blue - 逃逸蓝（右手）
        } else {
            this.color = color(192, 192, 192, 255); // Media Silver - 媒介银（左手）
        }
    }
    update() {
        this.pos.add(this.vel);
        this.alpha -= 5;
    }
    show() {
        push();
        noStroke();
        fill(this.color.levels[0], this.color.levels[1], this.color.levels[2], this.alpha);
        ellipse(this.pos.x, this.pos.y, random(2, 5));
        pop();
    }
}

// 波纹类
class Ripple {
    constructor(level, handX, handY) {
        // 将手的位置映射到画布坐标
        this.originX = handX !== undefined ? map(handX, 1, 0, -width/2, width/2) : 0;
        this.originY = handY !== undefined ? map(handY, 0, 1, -height/2, height/2) : 0;

        this.r = 100;
        this.alpha = 255;
        this.weight = 5;
    }
    update() {
        this.r += 10;
        this.alpha -= 4;
    }
    show() {
        push();
        noFill();
        stroke(255, this.alpha);
        strokeWeight(this.weight);
        ellipse(this.originX, this.originY, this.r, this.r);
        pop();
    }
}

// 音乐控制函数
function startMusic(rootNote) {
    // 创建一个简单的循环
    if (loop) {
        loop.dispose();
    }

    // 设置音量初始值
    Tone.Destination.volume.value = -20;

    // 创建循环模式
    const pattern = [
        rootNote,
        rootNote + "4",
        rootNote.replace("3", "4"),
        rootNote + "5"
    ];

    loop = new Tone.Loop((time) => {
        const note = pattern[Math.floor(Math.random() * pattern.length)];
        synth.triggerAttackRelease(note, "8n", time);
    }, "8n").start(0);

    Tone.Transport.start();
}

// 风格切换函数
function changeStyle(styleName) {
    currentStyle = styleName;

    // 清除现有循环
    if (loop) {
        loop.dispose();
    }

    switch(styleName) {
        case 'techno':
            // Departure: 未来出发 - 破碎的几何碎片、尖锐的边缘
            synth.set({
                oscillator: { type: "sawtooth" },
                envelope: {
                    attack: 0.01,
                    decay: 0.1,
                    sustain: 0.3,
                    release: 0.3
                }
            });

            loop = new Tone.Loop((time) => {
                const notes = ["C2", "C2", "D#2", "F2"];
                const note = notes[Math.floor(time * 4) % notes.length];
                synth.triggerAttackRelease(note, "16n", time);
            }, "8n").start(0);

            // 视觉风格：尖锐的多边形碎片
            drawMirrorVisuals = function(spectrum, level, mirrorAlpha) {
                if (mirrorAlpha < 0.01) return;

                let instability = 1 + (1.0 - mirrorAlpha) * 3;

                // 多层锐利三角形
                for (let layer = 0; layer < 5; layer++) {
                    push();
                    let alpha = (200 - layer * 30) * mirrorAlpha;
                    if (alpha < 5) { pop(); continue; }

                    stroke(165, 180, 252, alpha);
                    strokeWeight((1 + layer * 0.5) * mirrorAlpha);
                    noFill();

                    let baseSize = 100 + layer * 50 + level * 0.5;
                    let segments = 3; // 三角形

                    beginShape();
                    for (let i = 0; i <= segments; i++) {
                        let angle = map(i, 0, segments, 0, TWO_PI) + frameCount * 0.01 * (layer % 2 === 0 ? 1 : -1);
                        let freqIdx = Math.floor(map(i, 0, segments, 0, 64));
                        let amp = map(spectrum[freqIdx], -100, -30, 0, 50 * instability);
                        let r = baseSize + amp;
                        let x = r * cos(angle);
                        let y = r * sin(angle);
                        vertex(x, y);
                    }
                    endShape(CLOSE);
                    pop();
                }

                // 添加放射线
                if (mirrorAlpha > 0.3) {
                    push();
                    stroke(192, 192, 192, 80 * mirrorAlpha);
                    strokeWeight(1 * mirrorAlpha);
                    for (let i = 0; i < 12; i++) {
                        let angle = map(i, 0, 12, 0, TWO_PI) + frameCount * 0.005;
                        let r1 = 150;
                        let r2 = 250 + level * 0.3;
                        line(r1 * cos(angle), r1 * sin(angle), r2 * cos(angle), r2 * sin(angle));
                    }
                    pop();
                }
            };
            break;

        case 'zen':
            // Transit: 正在穿越 - 流动的波纹、柔和的曲线
            synth.set({
                oscillator: { type: "sine" },
                envelope: {
                    attack: 0.5,
                    decay: 0.5,
                    sustain: 0.8,
                    release: 2
                }
            });

            loop = new Tone.Loop((time) => {
                const scale = ["C3", "D3", "E3", "G3", "A3", "C4"];
                const note = scale[Math.floor(Math.random() * scale.length)];
                synth.triggerAttackRelease(note, "2n", time);
            }, "4n").start(0);

            // 视觉风格：流动的波纹
            drawMirrorVisuals = function(spectrum, level, mirrorAlpha) {
                if (mirrorAlpha < 0.01) return;

                // 多层柔和波纹
                for (let layer = 0; layer < 8; layer++) {
                    push();
                    let alpha = (150 - layer * 15) * mirrorAlpha;
                    if (alpha < 5) { pop(); continue; }

                    noFill();
                    stroke(192, 192, 192, alpha);
                    strokeWeight((1.5 + layer * 0.3) * mirrorAlpha);

                    let baseRadius = 80 + layer * 30;
                    let freqIdx = Math.floor(map(layer, 0, 8, 0, 64));
                    let amp = map(spectrum[freqIdx], -100, -30, 0, 60 + level * 0.5);

                    ellipse(0, 0, baseRadius + amp, baseRadius + amp);
                    pop();
                }

                // 添加流动曲线
                push();
                noFill();
                stroke(165, 180, 252, 120 * mirrorAlpha);
                strokeWeight(2 * mirrorAlpha);
                beginShape();
                for (let i = 0; i < 100; i++) {
                    let angle = map(i, 0, 100, 0, TWO_PI * 2);
                    let r = 120 + level * 0.3 + sin(angle * 3 + frameCount * 0.02) * 30;
                    let x = r * cos(angle);
                    let y = r * sin(angle);
                    vertex(x, y);
                }
                endShape();
                pop();
            };
            break;

        case 'retro':
            // Arrival: 已经抵达 - 稳定的几何图形、对称的结构
            synth.set({
                oscillator: { type: "square" },
                envelope: {
                    attack: 0.01,
                    decay: 0.1,
                    sustain: 0.1,
                    release: 0.1
                }
            });

            loop = new Tone.Loop((time) => {
                const notes = ["E4", "E4", "E4", "C4", "E4", "G4", "G3"];
                const note = notes[Math.floor(time * 8) % notes.length];
                synth.triggerAttackRelease(note, "8n", time);
            }, "8n").start(0);

            // 视觉风格：稳定的对称几何
            drawMirrorVisuals = function(spectrum, level, mirrorAlpha) {
                if (mirrorAlpha < 0.01) return;

                // 正方形和十字
                push();
                stroke(44, 62, 80, 180 * mirrorAlpha); // Void Deep
                strokeWeight(3 * mirrorAlpha);
                noFill();

                let size = 200 + level * 0.5;
                // 旋转的正方形
                for (let sq = 0; sq < 3; sq++) {
                    push();
                    rotate(frameCount * 0.005 * (sq % 2 === 0 ? 1 : -1) + sq * PI / 4);
                    rectMode(CENTER);
                    let freqIdx = Math.floor(map(sq, 0, 3, 0, 64));
                    let amp = map(spectrum[freqIdx], -100, -30, 0, 40);
                    rect(0, 0, size - sq * 40 + amp, size - sq * 40 + amp);
                    pop();
                }
                pop();

                // 十字线
                push();
                stroke(192, 192, 192, 150 * mirrorAlpha);
                strokeWeight(2 * mirrorAlpha);
                let crossSize = 150 + level * 0.3;
                line(-crossSize, 0, crossSize, 0);
                line(0, -crossSize, 0, crossSize);
                pop();

                // 对称的角标记
                push();
                stroke(165, 180, 252, 200 * mirrorAlpha);
                strokeWeight(3 * mirrorAlpha);
                let cornerSize = 100;
                let gap = 30;
                // 四个角
                line(-cornerSize, -cornerSize, -cornerSize + gap, -cornerSize);
                line(-cornerSize, -cornerSize, -cornerSize, -cornerSize + gap);

                line(cornerSize, -cornerSize, cornerSize - gap, -cornerSize);
                line(cornerSize, -cornerSize, cornerSize, -cornerSize + gap);

                line(-cornerSize, cornerSize, -cornerSize + gap, cornerSize);
                line(-cornerSize, cornerSize, -cornerSize, cornerSize - gap);

                line(cornerSize, cornerSize, cornerSize - gap, cornerSize);
                line(cornerSize, cornerSize, cornerSize, cornerSize - gap);
                pop();
            };
            break;

        default:
            // 默认风格
            synth.set({
                oscillator: { type: "triangle" }
            });
            loop = new Tone.Loop((time) => {
                const pattern = ["C3", "E3", "G3", "C4"];
                const note = pattern[Math.floor(Math.random() * pattern.length)];
                synth.triggerAttackRelease(note, "8n", time);
            }, "8n").start(0);
            break;
    }

    Tone.Transport.start();

    // 更新状态显示
    document.getElementById('status').innerText = `已切换到 ${styleName.toUpperCase()} 风格`;
}

// ========================================
// 技术原野粒子系统 - Wilderness Particles
// ========================================

// 绘制技术原野粒子背景
function drawWildernessParticles() {
    push();
    // 使用更低的透明度，营造深邃的背景感
    for (let p of wildernessParticles) {
        p.update();
        p.show();
    }
    pop();
}

// 技术原野粒子类 - 偏斜的原子 (Clinamen Particles)
class WildernessParticle {
    constructor(initial = true) {
        this.reset(initial);
    }

    reset(initial = false) {
        // --- 空间分布：更宽广的生成范围 ---
        this.x = random(-width * 0.5, width * 1.5);

        // y轴逻辑：如果是初始帧，随机分布；否则从屏幕最上方生成
        if (initial) {
            this.y = random(-height * 0.5, height * 1.5);
        } else {
            this.y = -50; // 从屏幕顶部上方开始
        }

        // --- 深度 (z)：深邃的虚空感 ---
        // depth: 0-1，值越小越远
        this.depth = random(0.1, 1);

        // 映射到 z 坐标（模拟 3D）
        this.z = map(this.depth, 0.1, 1, -2000, -100);

        // --- 核心叙事：逃逸现实重力的物理学 ---

        // 1. 失重感：速度极慢，且恒定（没有重力加速度）
        // 越远的粒子越慢，营造巨大的空间视差
        this.speedY = map(this.depth, 0.1, 1, 0.3, 1.5);

        // 2. 偏斜 (The Swerve)：所有粒子都带有一种不可解释的侧向漂移
        // 这代表了逃离线性叙事的"逃逸线"
        this.swerveX = map(this.depth, 0.1, 1, 0.1, 0.5);
        this.swervePhase = random(TWO_PI); // 每个粒子有独立的漂移相位

        // 材质：微弱的、孤独的数据尘埃
        let seed = random(1);
        if (seed < 0.7) {
            // 70% 黯淡的银灰 - 媒介银
            this.col = color(192, 192, 192, 120);
        } else if (seed < 0.95) {
            // 25% 稀缺的逃逸蓝
            this.col = color(165, 180, 252, 150);
        } else {
            // 5% 高亮白 - 偶尔闪现的真理火花
            this.col = color(255, 255, 255, 200);
        }
    }

    update() {
        // --- 运动逻辑：偏斜坠落 ---

        // 缓慢垂直下落
        this.y += this.speedY;

        // 侧向偏斜（sin波动 + 线性漂移）
        this.x += this.swerveX + sin(frameCount * 0.02 + this.swervePhase) * 0.15;

        // 边界检查：当掉出屏幕下方时，回到上方
        if (this.y > height + 50) {
            this.y = -50;
            this.x = random(-width * 0.5, width * 1.5);
        }

        // 如果偏斜出了右边界，从左边回来
        if (this.x > width * 1.5) {
            this.x = -width * 0.5;
        }
    }

    show() {
        push();
        // 粒子大小随深度变化，极远处的几乎不可见
        let s = map(this.depth, 0.1, 1, 0.5, 2.0);

        noStroke();
        fill(this.col);
        ellipse(this.x, this.y, s);
        pop();
    }
}