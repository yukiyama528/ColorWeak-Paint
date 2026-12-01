const canvas = document.getElementById('glCanvas');
const gl = canvas.getContext('webgl', { preserveDrawingBuffer: true });

if (!gl) {
    alert('您的浏览器不支持 WebGL，请更换 Chrome 或 Edge 浏览器。');
}

const offscreenCanvas = document.createElement('canvas');
offscreenCanvas.width = 2000;
offscreenCanvas.height = 1500;
const offscreenCtx = offscreenCanvas.getContext('2d');
offscreenCtx.fillStyle = '#ffffff';
offscreenCtx.fillRect(0, 0, 2000, 1500);

const colorPicker = document.getElementById('colorPicker');
const sizeSlider = document.getElementById('sizeSlider');
const opacitySlider = document.getElementById('opacitySlider');
const contrastSlider = document.getElementById('contrastSlider');
const eraserBtn = document.getElementById('eraserBtn');
const clearBtn = document.getElementById('clearBtn');
const pickerBtn = document.getElementById('pickerBtn');
const undoBtn = document.getElementById('undoBtn');
const splitBtn = document.getElementById('splitBtn');
const downloadOriginalBtn = document.getElementById('downloadOriginalBtn');
const downloadFilteredBtn = document.getElementById('downloadFilteredBtn');
const resetZoomBtn = document.getElementById('resetZoomBtn');
const severitySlider = document.getElementById('levelSlider');
const levelValue = document.getElementById('levelValue');
const cvdTypeSelect = document.getElementById('cvdTypeSelect');

const vsSource = `
    attribute vec2 a_position;
    varying vec2 v_texCoord;
    void main() {
        gl_Position = vec4(a_position, 0.0, 1.0);
        v_texCoord = vec2((a_position.x + 1.0) / 2.0, 1.0 - (a_position.y + 1.0) / 2.0);
    }
`;

const fsSource = `
    precision mediump float;
    uniform sampler2D u_image;
    uniform float u_strength;
    uniform float u_contrast;
    uniform float u_mode; // 0 = simulate, 1 = enhance
    uniform float u_type; // 0 = deuteranomaly, 1 = tritanomaly
    uniform float u_isSplit;
    varying vec2 v_texCoord;

    void main() {
        vec4 color = texture2D(u_image, v_texCoord);
        if (color.a < 0.1) discard;
        
        float r = color.r;
        float g = color.g;
        float b = color.b;
        float newR, newG, newB;

        bool applyFilter = true;
        if (u_isSplit > 0.5 && v_texCoord.x < 0.5) {
            applyFilter = false;
        }

        if (applyFilter) {
            if (u_type < 0.5) { // 红绿色弱
                if (u_mode < 0.5) { 
                    newR = (0.367322 * r + 0.860646 * g - 0.227968 * b) * u_strength + r * (1.0 - u_strength);
                    newG = (0.280085 * r + 0.672501 * g + 0.047413 * b) * u_strength + g * (1.0 - u_strength);
                    newB = (-0.011820 * r + 0.042940 * g + 0.968881 * b) * u_strength + b * (1.0 - u_strength);
                } else { 
                    float simR = 0.367322 * r + 0.860646 * g - 0.227968 * b;
                    float simG = 0.280085 * r + 0.672501 * g + 0.047413 * b;
                    float simB = -0.011820 * r + 0.042940 * g + 0.968881 * b;
                    float errR = r - simR;
                    float errG = g - simG;
                    newR = r + (errR * 0.0) * u_strength;
                    newG = g + (errG * 0.7) * u_strength;
                    newB = b + ((errR * 1.0) + (errG * 1.0)) * u_strength;
                }
            } else { 
                if (u_mode < 0.5) {
                    newR = (0.950 * r + 0.050 * g) * u_strength + r * (1.0 - u_strength);
                    newG = (0.433 * g + 0.567 * b) * u_strength + g * (1.0 - u_strength);
                    newB = (0.475 * g + 0.525 * b) * u_strength + b * (1.0 - u_strength);
                } else {
                    float simR = 0.950 * r + 0.050 * g;
                    float simG = 0.433 * g + 0.567 * b;
                    float simB = 0.475 * g + 0.525 * b;
                    float errR = r - simR;
                    float errG = g - simG;
                    float errB = b - simB;
                    newR = r + (errR * 0.5) * u_strength;
                    newG = g + (errG * 1.0) * u_strength;
                    newB = b + (errB * 0.5) * u_strength;
                }
            }
            
            
            newR = ((newR - 0.5) * u_contrast + 0.5);
            newG = ((newG - 0.5) * u_contrast + 0.5);
            newB = ((newB - 0.5) * u_contrast + 0.5);
            
            r = clamp(newR, 0.0, 1.0);
            g = clamp(newG, 0.0, 1.0);
            b = clamp(newB, 0.0, 1.0);
        }

        if (u_isSplit > 0.5 && abs(v_texCoord.x - 0.5) < 0.001) {
            gl_FragColor = vec4(1.0, 0.0, 0.0, 1.0);
        } else {
            gl_FragColor = vec4(r, g, b, color.a);
        }
    }
`;

function createShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
}

const vertexShader = createShader(gl, gl.VERTEX_SHADER, vsSource);
const fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fsSource);
const program = gl.createProgram();
gl.attachShader(program, vertexShader);
gl.attachShader(program, fragmentShader);
gl.linkProgram(program);
gl.useProgram(program);

const positionBuffer = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
    -1, -1,  1, -1, -1, 1,
    -1, 1,  1, -1,  1, 1
]), gl.STATIC_DRAW);
const positionLocation = gl.getAttribLocation(program, 'a_position');
gl.enableVertexAttribArray(positionLocation);
gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

const texture = gl.createTexture();
gl.bindTexture(gl.TEXTURE_2D, texture);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

const u_strength = gl.getUniformLocation(program, 'u_strength');
const u_contrast = gl.getUniformLocation(program, 'u_contrast');
const u_mode = gl.getUniformLocation(program, 'u_mode');
const u_type = gl.getUniformLocation(program, 'u_type');
const u_isSplit = gl.getUniformLocation(program, 'u_isSplit');

function renderWebGL() {
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, offscreenCanvas);
    
    gl.uniform1f(u_strength, severitySlider.value / 100);
    gl.uniform1f(u_contrast, contrastSlider.value / 100);
    gl.uniform1f(u_mode, document.querySelector('input[name="mode"]:checked').value === 'simulate' ? 0 : 1);
    gl.uniform1f(u_type, cvdTypeSelect.value === 'deuteranomaly' ? 0 : 1);
    gl.uniform1f(u_isSplit, isSplit ? 1 : 0);

    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
}

let drawing = false;
let points = [];
let isEraser = false;
let isPicker = false;
let currentColor = '#FF0000';
let isSplit = false;
let historyStack = [];
const maxHistory = 20;

function showToast(msg) {
    const toast = document.getElementById('toast');
    if(!toast) return;
    toast.innerText = msg;
    toast.style.opacity = '1';
    setTimeout(() => toast.style.opacity = '0', 2000);
}

function getCoords(e) {
    const rect = canvas.getBoundingClientRect();
    let clientX, clientY;
    if(e.touches && e.touches.length > 0){
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
    }else{
        clientX = e.clientX;
        clientY = e.clientY;
    }
    const scaleX = 2000 / rect.width;
    const scaleY = 1500 / rect.height;
    return {
        x: (clientX - rect.left) * scaleX,
        y: (clientY - rect.top) * scaleY
    };
}

function handleDown(e){
    if(e.type === 'touchstart') e.preventDefault();

    if(isPicker){
        const coords = getCoords(e);
        const pixel = offscreenCtx.getImageData(coords.x, coords.y, 1, 1).data;
        showToast(`RGB: (${pixel[0]}, ${pixel[1]}, ${pixel[2]})`);
        isPicker = false;
        return;
    }

    drawing = true;
    points = [];
    const coords = getCoords(e);
    points.push(coords);

    offscreenCtx.strokeStyle = isEraser ? '#FFFFFF' : currentColor;
    offscreenCtx.globalAlpha = isEraser ? 1 : (opacitySlider.value / 100);
    
    offscreenCtx.beginPath();
    offscreenCtx.arc(coords.x, coords.y, offscreenCtx.lineWidth / 2, 0, Math.PI * 2);
    offscreenCtx.fill();
    renderWebGL(); 
}

function handleMove(e){
    if(!drawing) return;
    if(e.type === 'touchmove') e.preventDefault();

    const coords = getCoords(e);
    points.push(coords);

    if(points.length >= 3){
        const p1 = points[points.length - 3], p2 = points[points.length - 2], p3 = points[points.length - 1];
        const xc  = (p2.x + p3.x) / 2, yc = (p2.y + p3.y) / 2;

        offscreenCtx.beginPath();
        offscreenCtx.moveTo(p1.x, p1.y);
        offscreenCtx.quadraticCurveTo(p2.x, p2.y, xc, yc);
        offscreenCtx.stroke();
        renderWebGL();
    }
}

function handleUp() {
    drawing = false; 
    if(historyStack.length >= maxHistory) historyStack.shift();
    const snapshot = new Image();
    snapshot.src = offscreenCanvas.toDataURL();
    historyStack.push(snapshot);
}

canvas.addEventListener('mousedown', handleDown);
canvas.addEventListener('mousemove', handleMove);
canvas.addEventListener('mouseup', handleUp);
canvas.addEventListener('mouseleave', handleUp);
canvas.addEventListener('touchstart', handleDown, { passive: false});
canvas.addEventListener('touchmove', handleMove,{ passive: false});
canvas.addEventListener('touchend', handleUp);

colorPicker.addEventListener('input', (e) => { currentColor = e.target.value; isEraser = false; });
sizeSlider.addEventListener('input', (e) => { offscreenCtx.lineWidth = e.target.value; });
opacitySlider.addEventListener('input', (e) => { offscreenCtx.globalAlpha = e.target.value / 100; });
contrastSlider.addEventListener('input', renderWebGL);
severitySlider.addEventListener('input', (e) => { levelValue.textContent = e.target.value; renderWebGL(); });
cvdTypeSelect.addEventListener('change', renderWebGL);
document.querySelectorAll('input[name="mode"]').forEach(radio => radio.addEventListener('change', renderWebGL));

eraserBtn.addEventListener('click', () => { isEraser = true; showToast("橡皮擦开启"); });
pickerBtn.addEventListener('click', () => { isPicker = !isPicker; showToast(isPicker ? "吸管开启" : "吸管关闭"); });
splitBtn.addEventListener('click', () => { isSplit = !isSplit; renderWebGL(); });

clearBtn.addEventListener('click', () => {
    offscreenCtx.fillStyle = '#ffffff'; 
    offscreenCtx.fillRect(0, 0, 2000, 1500); 
    renderWebGL();
    handleUp();
    showToast("已清空");
});

undoBtn.addEventListener('click', () => {
    if(historyStack.length > 1){
        historyStack.pop();
        const previousState = historyStack[historyStack.length - 1];
        offscreenCtx.clearRect(0, 0, 2000, 1500);
        offscreenCtx.drawImage(previousState, 0, 0);
        renderWebGL();
        showToast("已撤销");
    }
});

resetZoomBtn.addEventListener('click', () => {
    renderWebGL();
});

downloadOriginalBtn.addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = 'ColorWeak_Original.png';
    link.href = offscreenCanvas.toDataURL('image/png');
    link.click();
});

downloadFilteredBtn.addEventListener('click', () => {
    const link = document.createElement('a');
    link.download = 'ColorWeak_Filtered.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
});

const startTestBtn = document.getElementById('startTestBtn');
const testModal = document.getElementById('testModal');
const testBtns = document.querySelectorAll('.test-btn');
startTestBtn.addEventListener('click', () => { testModal.style.display = 'flex'; });
testBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
        const type = e.currentTarget.getAttribute('data-type');
        testModal.style.display = 'none';
        if(type === 'redGreen'){
            cvdTypeSelect.value = 'deuteranomaly'; severitySlider.value = 80; levelValue.textContent = 80;
            document.querySelector('input[value="enhance"]').checked = true;
        } else if (type === 'blueYellow'){
            cvdTypeSelect.value = 'tritanomaly'; severitySlider.value = 80; levelValue.textContent = 80;
            document.querySelector('input[value="enhance"]').checked = true;
        } else {
            severitySlider.value = 0; levelValue.textContent = 0;
        }
        renderWebGL();
    });
});

renderWebGL();