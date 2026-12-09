/* 立体迷宫 · 游戏逻辑
   从 Maze.html 拆出；改逻辑请直接编辑本文件。普通 script，不要改成 module。 */

(function(){
    // 检测移动端
    const isMobile = () => window.innerWidth <= 768 || ('ontouchstart' in window);
    
    // 本地存储key
    const STORAGE_KEY = 'maze_game_history';
    const HISTORY_VERSION = 2;
    const HISTORY_LIMIT = 200;
    
    // 模式相关
    let currentMode = 'easy';
    let ROWS = 7, COLS = 7;
    let START, END;
    
    // 历史记录数组
    let historyRecords = [];
    
    // 当前游戏状态
    let currentLayers = [];
    let blankLayers = [];
    let pathPositions = [];
    let submittedBest = 0;
    let hasSubmitted = false;
    let isTimeOutPending = false;
    let isInfiniteMode = false;
    
    // 无限模式正向计时
    let infiniteTimer = 0;
    let infiniteTimerInterval = null;
    let infiniteStart = 0;
    let penaltyTotalMs = 0;
    
    // 本局游戏的最优记录
    let bestValidRecord = null;
    let bestInvalidRecord = null;
    
    let totalSeconds = 45 * 60;
    let timerDeadline = 0;
    let gameActive = false;
    let timerInterval = null;
    let penaltyInterval = null;
    let penaltyActive = false;
    let penaltyStartedAt = 0;
    let density = 30;
    let timeLimitMinutes = 45;
    
    // 中间三层
    let order = [1, 2, 3];
    let rotations = [0, 0, 0];
    let baseLayers = null;

    let selectedLayerIndex = -1;
    
    // 层间高亮开关
    let layerHighlightEnabled = true;

    // UI元素
    const toastMessage = document.getElementById('toastMessage');
    const mainMenu = document.getElementById('mainMenu');
    const gameScreen = document.getElementById('gameScreen');
    const historyScreen = document.getElementById('historyScreen');
    const difficultyModal = document.getElementById('difficultyModal');
    const hardConfirmModal = document.getElementById('hardConfirmModal');
    const penaltyModal = document.getElementById('penaltyModal');
    const penaltyTimer = document.getElementById('penaltyTimer');
    const densitySlider = document.getElementById('obstacleDensity');
    const densitySpan = document.getElementById('densityValue');
    const timeLimitSlider = document.getElementById('timeLimitSlider');
    const timeLimitValue = document.getElementById('timeLimitValue');
    const infiniteTimeCheckbox = document.getElementById('infiniteTimeCheckbox');
    const layerHighlightCheckbox = document.getElementById('layerHighlightCheckbox');
    const startBtn = document.getElementById('startGameBtn');
    const easyModeBtn = document.getElementById('easyModeBtn');
    const hardModeBtn = document.getElementById('hardModeBtn');
    const confirmHardBtn = document.getElementById('confirmHardBtn');
    const cancelHardBtn = document.getElementById('cancelHardBtn');
    const viewHistoryBtn = document.getElementById('viewHistoryBtn');
    const viewRulesBtn = document.getElementById('viewRulesBtn');
    const rulesModal = document.getElementById('rulesModal');
    const closeRulesBtn = document.getElementById('closeRulesBtn');
    const backToMainBtn = document.getElementById('backToMainBtn');
    const exportHistoryBtn = document.getElementById('exportHistoryBtn');
    const historyList = document.getElementById('historyList');
    const previewModal = document.getElementById('previewModal');
    const closePreviewBtn = document.getElementById('closePreviewBtn');
    const previewContent = document.getElementById('previewContent');
    const timeUpModal = document.getElementById('timeUpModal');
    const timeUpSteps = document.getElementById('timeUpSteps');
    const timeUpHistoryBtn = document.getElementById('timeUpHistoryBtn');
    const timeUpBackBtn = document.getElementById('timeUpBackBtn');
    const modeIndicator = document.getElementById('modeIndicator');
    
    const gameTimerSpan = document.getElementById('gameTimer');
    const currentStepsSpan = document.getElementById('currentSteps');
    const submittedBestSpan = document.getElementById('submittedBest');
    const gameGridContainer = document.getElementById('gameGridContainer');
    const undoBtn = document.getElementById('undoBtn');
    const undoFiveBtn = document.getElementById('undoFiveBtn');
    const clearPathBtn = document.getElementById('clearPathBtn');
    const resetBoardBtn = document.getElementById('resetBoardBtn');
    const submitGameBtn = document.getElementById('submitGameBtn');
    const exitGameBtn = document.getElementById('exitGameBtn');

    // 监听层间高亮开关
    layerHighlightCheckbox.addEventListener('change', (e) => {
        layerHighlightEnabled = e.target.checked;
        if (gameActive) {
            // 立即刷新高亮显示
            applyLayerConnectionHighlights();
        }
    });

    function showMessage(msg) {
        toastMessage.innerText = msg;
        toastMessage.classList.add('show');
        setTimeout(() => {
            toastMessage.classList.remove('show');
        }, 2000);
    }

    function formatTime(sec) {
        if (sec < 0) sec = 0;
        let m = Math.floor(sec / 60);
        let s = (sec % 60).toFixed(1);
        return `${m}:${s.padStart(4,'0')}`;
    }

    function formatInfiniteTime(sec) {
        let minutes = Math.floor(sec / 60);
        let seconds = (sec % 60).toFixed(1);
        return `${minutes}:${seconds.padStart(4,'0')}`;
    }

    function startInfiniteTimer() {
        if (infiniteTimerInterval) clearInterval(infiniteTimerInterval);
        infiniteStart = Date.now();
        penaltyTotalMs = 0;
        infiniteTimer = 0;
        infiniteTimerInterval = setInterval(() => {
            if (gameActive && isInfiniteMode) {
                // 用起始时间戳求差；罚时期间冻结计时，符合原有设计
                infiniteTimer = Math.max(0, Math.floor((Date.now() - infiniteStart - penaltyTotalMs) / 1000));
            }
        }, 500);
    }

    function stopInfiniteTimer() {
        if (infiniteTimerInterval) {
            clearInterval(infiniteTimerInterval);
            infiniteTimerInterval = null;
        }
    }

    infiniteTimeCheckbox.addEventListener('change', (e) => {
        isInfiniteMode = e.target.checked;
        const slider = timeLimitSlider;
        const valueSpan = timeLimitValue;
        if (isInfiniteMode) {
            slider.disabled = true;
            valueSpan.innerText = '∞';
        } else {
            slider.disabled = false;
            valueSpan.innerText = timeLimitMinutes;
        }
    });

    timeLimitSlider.addEventListener('input', (e) => {
        if (!isInfiniteMode) {
            timeLimitMinutes = parseInt(e.target.value);
            timeLimitValue.innerText = timeLimitMinutes;
        }
    });

    function getPathStepCount() {
        if (pathPositions.length === 0) return 0;
        const startLayer = currentMode === 'easy' ? START.layer : START.layer + 5;
        const hasStart = pathPositions.some(p => p.layer === startLayer && p.r === START.r && p.c === START.c);
        return hasStart ? pathPositions.length - 1 : pathPositions.length;
    }

    function updateUndoFiveButton() {
        const stepCount = getPathStepCount();
        if (stepCount >= 5) {
            undoFiveBtn.disabled = false;
            undoFiveBtn.classList.remove('disabled');
        } else {
            undoFiveBtn.disabled = true;
            undoFiveBtn.classList.add('disabled');
        }
    }

    function undoFive() {
        if (!gameActive || penaltyActive) return;
        const stepCount = getPathStepCount();
        if (stepCount >= 5) {
            const startLayer = currentMode === 'easy' ? START.layer : START.layer + 5;
            const removedPositions = [];
            while (pathPositions.length > 0 && removedPositions.length < 5) {
                const last = pathPositions[pathPositions.length - 1];
                const isStart = (last.layer === startLayer && last.r === START.r && last.c === START.c);
                if (isStart) break;
                removedPositions.push(pathPositions.pop());
            }
            removedPositions.forEach(unpaintStep);
            updateStepsDisplay();
            showMessage(`已撤销 ${removedPositions.length} 步`);
        }
    }

    function getABCLabel(layerIndex, mode = currentMode) {
        if (mode === 'easy') {
            if (layerIndex === 0 || layerIndex === 4) return '';
            const slot = layerIndex - 1;
            const originalLayer = order[slot];
            const abcMap = {1: 'A', 2: 'B', 3: 'C'};
            return abcMap[originalLayer] || '';
        } else {
            if (layerIndex < 5) return '';
            const blankIndex = layerIndex - 5;
            if (blankIndex === 0 || blankIndex === 4) return '';
            const slot = blankIndex - 1;
            const originalLayer = order[slot];
            const abcMap = {1: 'A', 2: 'B', 3: 'C'};
            return abcMap[originalLayer] || '';
        }
    }

    function getSwappableLayers() {
        if (currentMode === 'easy') return [1, 2, 3];
        else return [6, 7, 8];
    }

    function getDrawableLayers() {
        if (currentMode === 'easy') return [0, 1, 2, 3, 4];
        else return [5, 6, 7, 8, 9];
    }

    function hasReachedEnd() {
        const endLayer = currentMode === 'easy' ? END.layer : END.layer + 5;
        return pathPositions.some(p => p.layer === endLayer && p.r === END.r && p.c === END.c);
    }

    function getPathSteps() {
        let steps = pathPositions.length;
        if (steps === 0) return 0;
        const endLayer = currentMode === 'easy' ? END.layer : END.layer + 5;
        const reachedEnd = pathPositions.some(p => p.layer === endLayer && p.r === END.r && p.c === END.c);
        if (reachedEnd) {
            return steps - 2;
        } else {
            return steps - 1;
        }
    }

    function hasAdjacentEmpty(layers, layer, r, c) {
        const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (let [dr, dc] of directions) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
                if (layers[layer][nr][nc] !== 1) return true;
            }
        }
        return false;
    }

    function generateRandomObstacles(dens) {
        let obstacles = [];
        let totalCells = ROWS * COLS * 5;
        let targetCount = Math.floor((dens / 100) * totalCells);
        let tempLayers = Array(5).fill().map(() => Array(ROWS).fill().map(() => Array(COLS).fill(0)));
        
        while (obstacles.length < targetCount) {
            let l = Math.floor(Math.random() * 5);
            let r = Math.floor(Math.random() * ROWS);
            let c = Math.floor(Math.random() * COLS);
            if (tempLayers[l][r][c] === 1) continue;
            if ((l === 0 && r === START?.r && c === START?.c) || (l === 4 && r === END?.r && c === END?.c)) continue;
            tempLayers[l][r][c] = 1;
            let causesIsolation = false;
            for (let dr = -1; dr <= 1; dr++) {
                for (let dc = -1; dc <= 1; dc++) {
                    if (dr === 0 && dc === 0) continue;
                    let nr = r + dr;
                    let nc = c + dc;
                    if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
                        if (tempLayers[l][nr][nc] === 0 && !hasAdjacentEmpty(tempLayers, l, nr, nc)) {
                            causesIsolation = true;
                            break;
                        }
                    }
                }
                if (causesIsolation) break;
            }
            if (causesIsolation) {
                tempLayers[l][r][c] = 0;
            } else {
                obstacles.push([l, r, c]);
            }
        }
        for (let l = 0; l < 5; l++) {
            for (let r = 0; r < ROWS; r++) {
                for (let c = 0; c < COLS; c++) {
                    if (tempLayers[l][r][c] !== 1 && !hasAdjacentEmpty(tempLayers, l, r, c)) {
                        tempLayers[l][r][c] = 1;
                    }
                }
            }
        }
        obstacles = [];
        for (let l = 0; l < 5; l++) {
            for (let r = 0; r < ROWS; r++) {
                for (let c = 0; c < COLS; c++) {
                    if (tempLayers[l][r][c] === 1) obstacles.push([l, r, c]);
                }
            }
        }
        return obstacles;
    }

    function buildBaseLayers(obstacles) {
        let layers = Array(5).fill().map(() => Array(ROWS).fill().map(() => Array(COLS).fill(0)));
        obstacles.forEach(([l,r,c]) => { if(l>=0 && l<5) layers[l][r][c] = 1; });
        return layers;
    }

    function generateRandomStartEnd(baseLayers) {
        let layers = baseLayers.map(layer => layer.map(row => [...row]));
        for (let r=0; r<ROWS; r++) {
            for (let c=0; c<COLS; c++) {
                if (layers[0][r][c] === 2) layers[0][r][c] = 0;
                if (layers[4][r][c] === 3) layers[4][r][c] = 0;
            }
        }
        let startCandidates = [];
        for (let r=0; r<ROWS; r++) {
            for (let c=0; c<COLS; c++) {
                if (layers[0][r][c] !== 1 && hasAdjacentEmpty(layers, 0, r, c)) {
                    startCandidates.push({r, c});
                }
            }
        }
        if (startCandidates.length === 0) {
            for (let r=0; r<ROWS; r++) {
                for (let c=0; c<COLS; c++) {
                    if (layers[0][r][c] !== 1) {
                        startCandidates.push({r, c});
                        break;
                    }
                }
                if (startCandidates.length > 0) break;
            }
        }
        let startPos = startCandidates[Math.floor(Math.random() * startCandidates.length)];
        layers[0][startPos.r][startPos.c] = 2;
        START = { layer:0, r:startPos.r, c:startPos.c };
        let endCandidates = [];
        for (let r=0; r<ROWS; r++) {
            for (let c=0; c<COLS; c++) {
                if (layers[4][r][c] !== 1 && hasAdjacentEmpty(layers, 4, r, c)) {
                    endCandidates.push({r, c});
                }
            }
        }
        if (endCandidates.length === 0) {
            for (let r=0; r<ROWS; r++) {
                for (let c=0; c<COLS; c++) {
                    if (layers[4][r][c] !== 1) {
                        endCandidates.push({r, c});
                        break;
                    }
                }
                if (endCandidates.length > 0) break;
            }
        }
        let endPos = endCandidates[Math.floor(Math.random() * endCandidates.length)];
        layers[4][endPos.r][endPos.c] = 3;
        END = { layer:4, r:endPos.r, c:endPos.c };
        return layers;
    }

    function rotateClockwise(mat) {
        let newMat = Array(ROWS).fill().map(()=>Array(COLS).fill(0));
        for (let i=0; i<ROWS; i++) {
            for (let j=0; j<COLS; j++) {
                newMat[j][ROWS-1-i] = mat[i][j];
            }
        }
        return newMat;
    }

    function rebuildFromBase(base) {
        let newLayers = base.map((layer, idx) => {
            if (idx === 0 || idx === 4) return layer.map(row => [...row]);
            else return [];
        });
        const raw = [null, base[1], base[2], base[3]];
        for (let slot = 0; slot < 3; slot++) {
            let src = order[slot];
            let rot = rotations[slot];
            let matrix = raw[src].map(row=>[...row]);
            for (let r=0; r<rot; r++) matrix = rotateClockwise(matrix);
            newLayers[slot+1] = matrix;
        }
        return newLayers;
    }

    function startPenalty() {
        if (penaltyActive) return;
        penaltyActive = true;
        penaltyStartedAt = Date.now();
        penaltyModal.style.display = 'flex';
        let timeLeft = 10;
        penaltyTimer.innerText = timeLeft;
        penaltyInterval = setInterval(() => {
            timeLeft -= 1;
            penaltyTimer.innerText = timeLeft;
            if (timeLeft <= 0) {
                clearInterval(penaltyInterval);
                penaltyModal.style.display = 'none';
                penaltyActive = false;
                // 无限模式的计时冻结罚时这一段
                penaltyTotalMs += Date.now() - penaltyStartedAt;
                if (isTimeOutPending && totalSeconds <= 0) {
                    isTimeOutPending = false;
                    handleTimeOut();
                }
            }
        }, 1000);
    }

    // 生成一条历史记录：提交 / 超时 / 退出共用，保证层序与路径都取当前状态
    function createRecord(status, steps, path) {
        const timeSpent = isInfiniteMode ? infiniteTimer : (timeLimitMinutes * 60 - totalSeconds);
        return {
            id: Date.now() + Math.random(),
            timestamp: new Date().toLocaleTimeString(),
            date: new Date().toLocaleDateString(),
            mode: currentMode,
            rows: ROWS,
            cols: COLS,
            status,
            bestLength: steps,
            timeSpent: isInfiniteMode ? formatInfiniteTime(timeSpent) : formatTime(timeSpent),
            initialLayers: baseLayers ? baseLayers.map(l => l.map(row => [...row])) : null,
            submittedPath: path && path.length ? path.map(p => ({ ...p })) : null,
            finalOrder: [...order],
            finalRotations: [...rotations]
        };
    }

    function handleTimeOut() {
        if (!gameActive) return;
        gameActive = false;
        if (timerInterval) clearInterval(timerInterval);
        if (bestValidRecord !== null) {
            historyRecords.push(bestValidRecord);
            saveHistoryToStorage();
        } else if (bestInvalidRecord !== null) {
            historyRecords.push(bestInvalidRecord);
            saveHistoryToStorage();
        } else if (!hasSubmitted) {
            historyRecords.push(createRecord('未完成', getPathSteps(), pathPositions));
            saveHistoryToStorage();
        }
        updateHistoryListDisplay();
        stopInfiniteTimer();
        const latest = historyRecords[historyRecords.length - 1];
        timeUpSteps.innerText = latest ? latest.bestLength : 0;
        timeUpModal.style.display = 'flex';
    }

    function newGame(mode, dens, timeMin, infinite) {
        if (timerInterval) clearInterval(timerInterval);
        if (penaltyInterval) clearInterval(penaltyInterval);
        stopInfiniteTimer();
        penaltyActive = false;
        isTimeOutPending = false;
        penaltyModal.style.display = 'none';
        currentMode = mode;
        modeIndicator.innerText = mode === 'easy' ? '简单' : '困难';
        if (mode === 'easy') {
            ROWS = 7;
            COLS = 7;
        } else {
            ROWS = 9;
            COLS = 9;
        }
        let obs = generateRandomObstacles(dens);
        let base = buildBaseLayers(obs);
        base = generateRandomStartEnd(base);
        baseLayers = base;
        order = [1, 2, 3];
        rotations = [0, 0, 0];
        if (mode === 'easy') {
            currentLayers = rebuildFromBase(baseLayers);
        } else {
            currentLayers = [];
            for (let i=0; i<5; i++) currentLayers.push(baseLayers[i].map(row => [...row]));
            blankLayers = [];
            for (let i=0; i<5; i++) blankLayers.push(Array(ROWS).fill().map(() => Array(COLS).fill(0)));
            updateBlankLayers();
        }
        pathPositions = [];
        submittedBest = 0;
        hasSubmitted = false;
        bestValidRecord = null;
        bestInvalidRecord = null;
        selectedLayerIndex = -1;
        submittedBestSpan.innerText = '0';
        
        if (infinite) {
            totalSeconds = Infinity;
            gameTimerSpan.innerText = '∞';
            startInfiniteTimer();
        } else {
            totalSeconds = timeMin * 60;
            updateTimerDisplay();
        }
        
        gameActive = true;
        renderGrid();
        if (!infinite) startTimer();
        updateUndoFiveButton();
    }

    function updateBlankLayers() {
        if (!blankLayers) return;
        for (let i=0; i<5; i++) {
            for (let r=0; r<ROWS; r++) {
                for (let c=0; c<COLS; c++) blankLayers[i][r][c] = 0;
            }
        }
        const raw = [null, baseLayers[1], baseLayers[2], baseLayers[3]];
        for (let slot = 0; slot < 3; slot++) {
            let src = order[slot];
            let rot = rotations[slot];
            let matrix = raw[src].map(row=>[...row]);
            for (let r=0; r<rot; r++) matrix = rotateClockwise(matrix);
            for (let r=0; r<ROWS; r++) {
                for (let c=0; c<COLS; c++) blankLayers[slot+1][r][c] = matrix[r][c];
            }
        }
        for (let r=0; r<ROWS; r++) {
            for (let c=0; c<COLS; c++) blankLayers[0][r][c] = baseLayers[0][r][c] === 1 ? 1 : 0;
        }
        for (let r=0; r<ROWS; r++) {
            for (let c=0; c<COLS; c++) blankLayers[4][r][c] = baseLayers[4][r][c] === 1 ? 1 : 0;
        }
    }

    // 重置层序与旋转（同时清空路径）
    function resetBoard() {
        if (!gameActive || penaltyActive || !baseLayers) return;
        const hadPath = pathPositions.length > 0;
        order = [1, 2, 3];
        rotations = [0, 0, 0];
        applyMiddleChange();
        showMessage(hadPath ? '层序已重置，路径已清空' : '层序已重置');
    }

    function applyMiddleChange() {
        if (!baseLayers) return;
        if (currentMode === 'easy') {
            currentLayers = rebuildFromBase(baseLayers);
        } else {
            updateBlankLayers();
        }
        pathPositions = [];
        selectedLayerIndex = -1;
        renderGrid();
        updateUndoFiveButton();
    }

    // 卡片交换动画：A、B 互换位置，两张都结束后回调
    // 回调不依赖动画一定播完：动画被中断/后台标签页不触发 onfinish 时，兜底定时器仍保证层序生效
    function animateSwap(cardA, cardB, onDone) {
        let done = false;
        const finish = () => { if (done) return; done = true; onDone(); };
        if (!cardA || !cardB || typeof cardA.animate !== 'function') { finish(); return; }
        const dx = cardB.offsetLeft - cardA.offsetLeft;
        const dy = cardB.offsetTop - cardA.offsetTop;
        if (dx === 0 && dy === 0) { finish(); return; }
        const opts = { duration: 300, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' };
        let finished = 0;
        const one = () => { if (++finished === 2) finish(); };
        cardA.animate(
            [{ transform: 'translate(0, 0)' }, { transform: `translate(${dx}px, ${dy}px)` }],
            opts
        ).onfinish = one;
        cardB.animate(
            [{ transform: 'translate(0, 0)' }, { transform: `translate(${-dx}px, ${-dy}px)` }],
            opts
        ).onfinish = one;
        setTimeout(finish, 420);
    }

    // 旋转某个可交换层（仅中间三层），并提示路径是否被清空
    function rotateLayer(layer) {
        const slot = currentMode === 'easy' ? layer - 1 : layer - 6;
        if (slot < 0 || slot > 2) return;
        const hadPath = pathPositions.length > 0;
        rotations[slot] = (rotations[slot] + 1) % 4;
        applyMiddleChange();
        const deg = rotations[slot] * 90;
        showMessage(hadPath ? `旋转 ${deg}°，路径已清空` : `旋转 ${deg}°`);
    }

    function handleLayerLabelClick(e) {
        if (penaltyActive) return;
        const label = e.currentTarget;
        const layer = parseInt(label.dataset.layer);
        
        // 只处理可交换的中间三层；PC 与移动端逻辑一致
        const swappable = getSwappableLayers();
        if (!swappable.includes(layer)) return;
        
        if (selectedLayerIndex === -1) {
            selectedLayerIndex = layer;
            updateSelectedHighlight();
            showMessage('已选择该层，再点另一层即可交换');
        } else if (selectedLayerIndex === layer) {
            selectedLayerIndex = -1;
            updateSelectedHighlight();
            showMessage('已取消选择');
        } else {
            const hadPath = pathPositions.length > 0;
            const cards = document.querySelectorAll('.layer-card');
            const card1 = cards[selectedLayerIndex];
            const card2 = cards[layer];
            const slot1 = currentMode === 'easy' ? selectedLayerIndex - 1 : selectedLayerIndex - 6;
            const slot2 = currentMode === 'easy' ? layer - 1 : layer - 6;
            [order[slot1], order[slot2]] = [order[slot2], order[slot1]];
            [rotations[slot1], rotations[slot2]] = [rotations[slot2], rotations[slot1]];
            animateSwap(card1, card2, applyMiddleChange);
            selectedLayerIndex = -1;
            showMessage(hadPath ? '层交换完成，路径已清空' : '层交换完成');
        }
    }

    function updateSelectedHighlight() {
        document.querySelectorAll('.layer-card').forEach((card, index) => {
            if (index === selectedLayerIndex) card.classList.add('selected');
            else card.classList.remove('selected');
        });
    }

    // 保存/恢复横向滚动位置：不按设备判断，只看容器是否真的溢出
    // （769-1024px 的非触屏 PC 也会走横向滚动布局，旧逻辑会漏掉这批窗口）
    function captureScrollPositions() {
        return Array.from(document.querySelectorAll('.layers-row')).map(c => c.scrollLeft);
    }
    
    function restoreScrollPositions(positions) {
        requestAnimationFrame(() => {
            document.querySelectorAll('.layers-row').forEach((container, index) => {
                if (container.scrollWidth > container.clientWidth + 1 && positions[index] != null) {
                    container.scrollLeft = positions[index];
                }
            });
        });
    }

    // 应用高亮样式到单元格 - 根据开关决定是否显示
    function applyLayerConnectionHighlights() {
        // 移除所有现有高亮
        document.querySelectorAll('.cell.layer-connection-highlight').forEach(cell => {
            cell.classList.remove('layer-connection-highlight');
        });
        
        // 如果高亮功能未启用，直接返回
        if (!layerHighlightEnabled) return;
        
        if (!gameActive) return;
        
        // 如果路径为空，不需要高亮
        if (pathPositions.length === 0) return;
        
        // 获取路径末端位置（最后一个格子）
        const lastPos = pathPositions[pathPositions.length - 1];
        if (!lastPos) return;
        
        // 只在可操作层之间高亮；困难模式的 0-4 是只读参考盘，不能落子
        const drawable = getDrawableLayers();

        // 检查上下层
        for (const deltaLayer of [-1, 1]) {
            const targetLayer = lastPos.layer + deltaLayer;
            if (!drawable.includes(targetLayer)) continue;
            
            // 获取目标层的格子数据
            const targetLayerData = currentMode === 'easy'
                ? currentLayers[targetLayer]
                : blankLayers[targetLayer - 5];
            
            // 检查同坐标格子是否可通行（不是障碍）
            if (targetLayerData && targetLayerData[lastPos.r] && targetLayerData[lastPos.r][lastPos.c] !== undefined) {
                const targetVal = targetLayerData[lastPos.r][lastPos.c];
                
                // 检查该格子是否已经在路径中
                const isAlreadyInPath = pathPositions.some(p => p.layer === targetLayer && p.r === lastPos.r && p.c === lastPos.c);
                
                // 不是障碍 且 不在路径中 才高亮
                if (targetVal !== 1 && !isAlreadyInPath) {
                    const selector = `.cell[data-layer="${targetLayer}"][data-row="${lastPos.r}"][data-col="${lastPos.c}"]`;
                    const cell = document.querySelector(selector);
                    if (cell) {
                        cell.classList.add('layer-connection-highlight');
                    }
                }
            }
        }
    }

    function renderGrid() {
        // 保存当前滚动位置
        const scrollPositions = captureScrollPositions();
        
        if (currentMode === 'easy') {
            let html = '<div class="layers-row">';
            for (let l=0; l<5; l++) {
                html += generateLayerCard(l);
            }
            html += '</div>';
            gameGridContainer.innerHTML = html;
        } else {
            let html = '<div class="game-section"><div class="section-title">📌 初始盘面（仅参考，不可操作）</div><div class="layers-row">';
            for (let l=0; l<5; l++) {
                html += generateLayerCard(l, true);
            }
            html += '</div></div><div class="game-section"><div class="section-title">🎮 操作盘面（可绘制路径）</div><div class="layers-row">';
            for (let l=5; l<10; l++) {
                html += generateLayerCard(l);
            }
            html += '</div></div>';
            gameGridContainer.innerHTML = html;
        }
        
        document.querySelectorAll('.layer-label').forEach(label => {
            const layer = parseInt(label.dataset.layer);
            const swappable = getSwappableLayers();
            if (swappable.includes(layer)) {
                label.addEventListener('click', handleLayerLabelClick);
                // PC端右键旋转；移动端用层标题上的 ↻ 按钮
                if (!isMobile()) {
                    label.addEventListener('contextmenu', (e) => {
                        if (penaltyActive) return;
                        e.preventDefault();
                        e.stopPropagation();
                        rotateLayer(layer);
                    });
                }
            }
        });

        document.querySelectorAll('.layer-tool').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (penaltyActive) return;
                rotateLayer(parseInt(btn.dataset.rotate));
            });
        });
        
        updateSelectedHighlight();
        updateStepsDisplay();
        
        // 恢复滚动位置（容器没有溢出时什么也不做）
        restoreScrollPositions(scrollPositions);
        
        // 应用层间高亮
        setTimeout(() => {
            applyLayerConnectionHighlights();
        }, 10);
    }

    function generateLayerCard(layerIndex, isInitialOnly = false) {
        let layerName = '';
        let cardClass = 'layer-card';
        let layerData;
        
        if (currentMode === 'easy') {
            layerName = layerIndex === 0 ? '顶层' : (layerIndex === 4 ? '底层' : `第${layerIndex}层`);
            layerData = currentLayers[layerIndex];
        } else {
            if (layerIndex < 5) {
                layerName = layerIndex === 0 ? '初始顶层' : (layerIndex === 4 ? '初始底层' : `初始第${layerIndex}层`);
                layerData = baseLayers[layerIndex];
                cardClass += ' initial';
            } else {
                const blankIndex = layerIndex - 5;
                if (blankIndex === 0) layerName = '操作顶层';
                else if (blankIndex === 1) layerName = '操作第1层';
                else if (blankIndex === 2) layerName = '操作第2层';
                else if (blankIndex === 3) layerName = '操作第3层';
                else if (blankIndex === 4) layerName = '操作底层';
                layerData = blankLayers[blankIndex];
                cardClass += ' blank';
            }
        }
        
        const abcHint = getABCLabel(layerIndex);
        const canRotate = getSwappableLayers().includes(layerIndex);
        const rotateSlot = currentMode === 'easy' ? layerIndex - 1 : layerIndex - 6;
        const rotateDeg = canRotate ? rotations[rotateSlot] * 90 : 0;
        
        let html = `<div class="${cardClass}" data-layer-index="${layerIndex}">`;
        html += `<div class="layer-label" data-layer="${layerIndex}" data-slot="${layerIndex-1}">`;
        html += `<span class="layer-name">${layerName}</span> <small>${abcHint}</small>`;
        if (canRotate && rotateDeg) html += `<span class="rotate-badge">${rotateDeg}°</span>`;
        if (canRotate) html += `<button type="button" class="layer-tool" data-rotate="${layerIndex}" title="旋转 90°" aria-label="旋转该层 90 度">↻</button>`;
        html += `</div>`;
        
        const gridClass = ROWS === 7 ? 'grid-7' : 'grid-9';
        html += `<div class="${gridClass}">`;
        
        for (let r=0; r<ROWS; r++) {
            for (let c=0; c<COLS; c++) {
                let val = layerData[r][c];
                let cellClass = 'cell';
                let pathIndex = -1;
                
                if (currentMode === 'easy') {
                    pathIndex = pathPositions.findIndex(p => p.layer === layerIndex && p.r === r && p.c === c);
                } else {
                    if (layerIndex >= 5) {
                        pathIndex = pathPositions.findIndex(p => p.layer === layerIndex && p.r === r && p.c === c);
                    }
                }
                let isPath = pathIndex !== -1;
                
                if (currentMode === 'hard' && layerIndex < 5) {
                    if (val === 1) cellClass += ' obstacle';
                    else if (val === 2) cellClass += ' start';
                    else if (val === 3) cellClass += ' end';
                    else cellClass += ' empty';
                } else if (currentMode === 'hard' && layerIndex >= 5) {
                    if (val === 1) cellClass += ' empty';
                    else if (val === 2) cellClass += ' start';
                    else if (val === 3) cellClass += ' end';
                    else cellClass += ' empty';
                    if (isPath) cellClass += ' path';
                } else {
                    if (val === 1) cellClass += ' obstacle';
                    else if (val === 2) cellClass += ' start';
                    else if (val === 3) cellClass += ' end';
                    else cellClass += ' empty';
                    if (isPath) cellClass += ' path';
                }
                
                html += `<div class="${cellClass}" data-layer="${layerIndex}" data-row="${r}" data-col="${c}">`;
                if (val === 2 && !(currentMode === 'hard' && layerIndex >= 5)) html += '🚩';
                else if (val === 3 && !(currentMode === 'hard' && layerIndex >= 5)) html += '🏁';
                else if (val === 1 && !(currentMode === 'hard' && layerIndex >= 5)) html += '⬛';
                else if (isPath) {
                    html += ' ';
                    html += `<span class="path-number">${pathIndex}</span>`;
                } else html += ' ';
                html += '</div>';
            }
        }
        html += '</div></div>';
        return html;
    }

    // ===== 增量绘制：落子/撤销只改变化的那一格，不再重建整块盘面 =====
    function cellEl(layer, row, col) {
        return gameGridContainer.querySelector(`.cell[data-layer="${layer}"][data-row="${row}"][data-col="${col}"]`);
    }

    function paintStep(pos, index) {
        const cell = cellEl(pos.layer, pos.r, pos.c);
        if (!cell) return;
        cell.classList.add('path');
        // 起点/终点格显示旗标，不显示序号（与整盘渲染保持一致）
        if (cell.classList.contains('start') || cell.classList.contains('end')) return;
        let badge = cell.querySelector('.path-number');
        if (!badge) {
            badge = document.createElement('span');
            badge.className = 'path-number';
            cell.appendChild(badge);
        }
        badge.textContent = index;
    }

    function unpaintStep(pos) {
        const cell = cellEl(pos.layer, pos.r, pos.c);
        if (!cell) return;
        cell.classList.remove('path');
        const badge = cell.querySelector('.path-number');
        if (badge) badge.remove();
    }

    // 尝试把某格接在路径末端；成功返回 true。鼠标点击与键盘共用这一套校验
    function tryMove(layer, row, col) {
        if (!gameActive || penaltyActive) return false;
        if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return false;
        if (hasReachedEnd()) {
            showMessage('路径已到达终点，请撤销或重置后继续规划路径');
            return false;
        }
        if (!getDrawableLayers().includes(layer)) return false;

        const layerData = currentMode === 'easy' ? currentLayers[layer] : blankLayers[layer - 5];
        const val = layerData[row][col];

        // 困难模式障碍块处理：只有路径当前位置四周的障碍块才触发罚时
        if (currentMode === 'hard' && val === 1) {
            if (pathPositions.length > 0) {
                const lastPos = pathPositions[pathPositions.length - 1];
                const isAdjacentToPath = (
                    (layer === lastPos.layer && Math.abs(row - lastPos.r) + Math.abs(col - lastPos.c) === 1) ||
                    (Math.abs(layer - lastPos.layer) === 1 && row === lastPos.r && col === lastPos.c)
                );
                if (isAdjacentToPath) {
                    startPenalty();
                } else {
                    showMessage('此处是障碍物，无法通行');
                }
            } else {
                showMessage('此处是障碍物，无法通行');
            }
            return false;
        }
        if (val === 1) return false;

        const newPos = { layer, r: row, c: col };
        const startLayer = currentMode === 'easy' ? START.layer : START.layer + 5;

        if (pathPositions.length === 0) {
            if (!(layer === startLayer && row === START.r && col === START.c)) {
                showMessage('必须从起点(红色🚩)开始');
                return false;
            }
        } else {
            const last = pathPositions[pathPositions.length - 1];
            const sameLayer = (last.layer === layer);
            const adjacent = sameLayer
                ? (Math.abs(last.r - row) + Math.abs(last.c - col) === 1)
                : (last.r === row && last.c === col && Math.abs(last.layer - layer) === 1);
            if (!adjacent) {
                showMessage('只能走相邻格子(同层四方向或上下层同列)');
                return false;
            }
            if (pathPositions.some(p => p.layer === layer && p.r === row && p.c === col)) {
                showMessage('不可重复经过');
                return false;
            }
        }

        pathPositions.push(newPos);
        paintStep(newPos, pathPositions.length - 1);
        updateStepsDisplay();
        return true;
    }

    function handleGridClick(e) {
        const cell = e.target.closest('.cell');
        if (!cell) return;
        const layer = parseInt(cell.dataset.layer);
        const row = parseInt(cell.dataset.row);
        const col = parseInt(cell.dataset.col);
        if (isNaN(layer) || isNaN(row) || isNaN(col)) return;
        tryMove(layer, row, col);
    }

    document.addEventListener('contextmenu', e => e.preventDefault());
    gameGridContainer.addEventListener('click', handleGridClick);

    function updateStepsDisplay() {
        currentStepsSpan.innerText = Math.max(0, getPathSteps());
        updateUndoFiveButton();
        // 更新高亮
        setTimeout(() => {
            applyLayerConnectionHighlights();
        }, 10);
    }

    function undo() {
        if (!gameActive || penaltyActive) return;
        if (pathPositions.length > 0) {
            const startLayer = currentMode === 'easy' ? START.layer : START.layer + 5;
            const last = pathPositions[pathPositions.length - 1];
            const isStart = (last.layer === startLayer && last.r === START.r && last.c === START.c);
            if (!isStart) {
                pathPositions.pop();
                unpaintStep(last);
                updateStepsDisplay();
            }
        }
    }

    // 只清空路径，保留层序与旋转
    function clearPath() {
        if (!gameActive || penaltyActive) return;
        if (pathPositions.length === 0) return;
        pathPositions = [];
        selectedLayerIndex = -1;
        renderGrid();
        updateUndoFiveButton();
        showMessage('路径已清空');
    }

    function updateBestRecord(steps, isValid, currentPath, currentOrder, currentRotations) {
        const timeSpent = isInfiniteMode ? infiniteTimer : (timeLimitMinutes * 60 - totalSeconds);
        if (isValid) {
            if (bestValidRecord === null) {
                bestValidRecord = {
                    id: Date.now() + Math.random(),
                    timestamp: new Date().toLocaleTimeString(),
                    date: new Date().toLocaleDateString(),
                    mode: currentMode,
                    rows: ROWS,
                    cols: COLS,
                    status: '已完成',
                    bestLength: steps,
                    timeSpent: isInfiniteMode ? formatInfiniteTime(timeSpent) : formatTime(timeSpent),
                    initialLayers: baseLayers ? baseLayers.map(l => l.map(row => [...row])) : null,
                    submittedPath: currentPath.length > 0 ? currentPath.map(p => ({...p})) : null,
                    finalOrder: [...currentOrder],
                    finalRotations: [...currentRotations]
                };
            } else if (steps > bestValidRecord.bestLength) {
                bestValidRecord.bestLength = steps;
                bestValidRecord.submittedPath = currentPath.length > 0 ? currentPath.map(p => ({...p})) : null;
                bestValidRecord.finalOrder = [...currentOrder];
                bestValidRecord.finalRotations = [...currentRotations];
                bestValidRecord.timeSpent = isInfiniteMode ? formatInfiniteTime(timeSpent) : formatTime(timeSpent);
            }
        } else {
            if (bestValidRecord === null) {
                if (bestInvalidRecord === null) {
                    bestInvalidRecord = {
                        id: Date.now() + Math.random(),
                        timestamp: new Date().toLocaleTimeString(),
                        date: new Date().toLocaleDateString(),
                        mode: currentMode,
                        rows: ROWS,
                        cols: COLS,
                        status: '未完成',
                        bestLength: steps,
                        timeSpent: isInfiniteMode ? formatInfiniteTime(timeSpent) : formatTime(timeSpent),
                        initialLayers: baseLayers ? baseLayers.map(l => l.map(row => [...row])) : null,
                        submittedPath: currentPath.length > 0 ? currentPath.map(p => ({...p})) : null,
                        finalOrder: [...currentOrder],
                        finalRotations: [...currentRotations]
                    };
                } else if (steps > bestInvalidRecord.bestLength) {
                    bestInvalidRecord.bestLength = steps;
                    bestInvalidRecord.submittedPath = currentPath.length > 0 ? currentPath.map(p => ({...p})) : null;
                    bestInvalidRecord.finalOrder = [...currentOrder];
                    bestInvalidRecord.finalRotations = [...currentRotations];
                    bestInvalidRecord.timeSpent = isInfiniteMode ? formatInfiniteTime(timeSpent) : formatTime(timeSpent);
                }
            }
        }
    }

    function submitPath() {
        if (!gameActive || penaltyActive) return;
        let steps = getPathSteps();
        const endLayer = currentMode === 'easy' ? END.layer : END.layer + 5;
        const reachedEnd = pathPositions.some(p => p.layer === endLayer && p.r === END.r && p.c === END.c);
        const isValid = steps > 0 && reachedEnd;
        if (isValid && steps > submittedBest) {
            submittedBest = steps;
            submittedBestSpan.innerText = submittedBest;
        }
        updateBestRecord(steps, isValid, pathPositions, order, rotations);
        hasSubmitted = true;
        pathPositions = [];
        selectedLayerIndex = -1;
        renderGrid();
        updateUndoFiveButton();
        showMessage(isValid ? '路径已提交！' : '未到达终点，无法提交有效路径');
    }

    function exitGame() {
        if (gameActive) {
            if (bestValidRecord !== null) {
                historyRecords.push(bestValidRecord);
                saveHistoryToStorage();
            } else if (bestInvalidRecord !== null) {
                historyRecords.push(bestInvalidRecord);
                saveHistoryToStorage();
            } else if (!hasSubmitted) {
                historyRecords.push(createRecord('未完成', getPathSteps(), pathPositions));
                saveHistoryToStorage();
            }
            updateHistoryListDisplay();
        }
        gameActive = false;
        if (timerInterval) clearInterval(timerInterval);
        if (penaltyInterval) clearInterval(penaltyInterval);
        stopInfiniteTimer();
        penaltyActive = false;
        penaltyModal.style.display = 'none';
        isTimeOutPending = false;
        mainMenu.classList.remove('hidden');
        gameScreen.classList.add('hidden');
    }

    function generatePreviewHTML(record) {
        if (!record.initialLayers) return '<div>无盘面数据</div>';
        const rows = record.rows || 7;
        const cols = record.cols || 7;
        const gridClass = rows === 7 ? 'preview-grid' : 'preview-grid hard';
        let html = '';
        
        html += '<div class="preview-section"><h4>📋 初始盘面（重置后状态）</h4><div class="preview-layers-row">';
        for (let l=0; l<5; l++) {
            let layerName = l===0?'顶层':(l===4?'底层':`第${l}层`);
            let abcHint = l===1?'A':(l===2?'B':(l===3?'C':''));
            html += '<div class="preview-layer-card">';
            html += `<div class="preview-layer-label">${layerName} <small>${abcHint}</small></div>`;
            html += `<div class="${gridClass}">`;
            for (let r=0; r<rows; r++) {
                for (let c=0; c<cols; c++) {
                    let val = record.initialLayers[l][r][c];
                    let cellClass = 'preview-cell';
                    if (val === 1) cellClass += ' obstacle';
                    else if (val === 2) cellClass += ' start';
                    else if (val === 3) cellClass += ' end';
                    else cellClass += ' empty';
                    html += `<div class="${cellClass}"></div>`;
                }
            }
            html += '</div></div>';
        }
        html += '</div></div>';
        
        if (record.submittedPath && record.submittedPath.length > 0) {
            html += '<div class="preview-section"><h4>🛤️ 提交路径</h4><div class="preview-layers-row">';
            let pathLayers = record.initialLayers.map(l => l.map(row => [...row]));
            const raw = [null, record.initialLayers[1], record.initialLayers[2], record.initialLayers[3]];
            for (let slot = 0; slot < 3; slot++) {
                let src = record.finalOrder[slot];
                let rot = record.finalRotations[slot];
                let matrix = raw[src].map(row=>[...row]);
                for (let r=0; r<rot; r++) {
                    let newMat = Array(rows).fill().map(()=>Array(cols).fill(0));
                    for (let i=0; i<rows; i++) {
                        for (let j=0; j<cols; j++) newMat[j][rows-1-i] = matrix[i][j];
                    }
                    matrix = newMat;
                }
                pathLayers[slot+1] = matrix;
            }
            record.submittedPath.forEach((p, idx) => {
                let targetLayer = p.layer;
                if (record.mode === 'hard' && p.layer >= 5) targetLayer = p.layer - 5;
                if (targetLayer < 5 && pathLayers[targetLayer] && pathLayers[targetLayer][p.r] && pathLayers[targetLayer][p.r][p.c] !== undefined) {
                    if (pathLayers[targetLayer][p.r][p.c] !== 2 && pathLayers[targetLayer][p.r][p.c] !== 3) {
                        pathLayers[targetLayer][p.r][p.c] = 4;
                    }
                }
            });
            for (let l=0; l<5; l++) {
                let layerName = l===0?'顶层':(l===4?'底层':`第${l}层`);
                let abcHint = '';
                if (l >= 1 && l <= 3) {
                    const originalLayer = record.finalOrder[l-1];
                    abcHint = {1:'A',2:'B',3:'C'}[originalLayer] || '';
                }
                let rotateHint = l>=1 && l<=3 ? `${record.finalRotations[l-1]*90}°` : '';
                html += '<div class="preview-layer-card">';
                html += `<div class="preview-layer-label">${layerName} <small>${abcHint}</small>`;
                if (rotateHint) html += ` <span class="preview-rotate-badge">${rotateHint}</span>`;
                html += `</div><div class="${gridClass}">`;
                for (let r=0; r<rows; r++) {
                    for (let c=0; c<cols; c++) {
                        let val = pathLayers[l][r][c];
                        let cellClass = 'preview-cell';
                        if (val === 1) cellClass += ' obstacle';
                        else if (val === 2) cellClass += ' start';
                        else if (val === 3) cellClass += ' end';
                        else if (val === 4) {
                            cellClass += ' path';
                            const pathIndex = record.submittedPath.findIndex(p => {
                                let tl = p.layer;
                                if (record.mode === 'hard' && p.layer >= 5) tl = p.layer - 5;
                                return tl === l && p.r === r && p.c === c;
                            });
                            html += `<div class="${cellClass}"><span class="preview-path-number">${pathIndex}</span></div>`;
                            continue;
                        } else cellClass += ' empty';
                        html += `<div class="${cellClass}"></div>`;
                    }
                }
                html += '</div></div>';
            }
            html += '</div></div>';
        }
        return html;
    }

    function showPreview(record) {
        previewContent.innerHTML = generatePreviewHTML(record);
        previewModal.style.display = 'flex';
    }

    function updateHistoryListDisplay() {
        let html = '';
        historyRecords.slice().reverse().forEach(record => {
            const statusClass = record.status === '已完成' ? 'completed' : 'failed';
            html += `<div class="history-item ${statusClass}" data-id="${record.id}">
                <div class="history-info">
                    <span class="history-time">${record.date} ${record.timestamp}</span>
                    <span class="history-status ${statusClass}">${record.status}</span>
                    <span class="history-data">${record.mode === 'easy' ? '简单' : '困难'}</span>
                    <span class="history-data">🏆 ${record.bestLength} 步</span>
                    <span class="history-data">⏱️ ${record.timeSpent}</span>
                </div>
                <div class="history-actions">
                    <button class="view-btn" data-id="${record.id}">👁️ 查看</button>
                    <button class="delete-btn" data-id="${record.id}">🗑️ 删除</button>
                </div>
            </div>`;
        });
        historyList.innerHTML = html || '<div style="color:#aaa; text-align:center; grid-column:span 2;">暂无历史记录</div>';
        document.querySelectorAll('.view-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = parseFloat(btn.dataset.id);
                const record = historyRecords.find(r => r.id === id);
                if (record) showPreview(record);
            });
        });
        document.querySelectorAll('.delete-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const id = parseFloat(btn.dataset.id);
                historyRecords = historyRecords.filter(r => r.id !== id);
                saveHistoryToStorage();
                updateHistoryListDisplay();
            });
        });
    }

    function startTimer() {
        if (timerInterval) clearInterval(timerInterval);
        timerDeadline = Date.now() + totalSeconds * 1000;
        timerInterval = setInterval(tickTimer, 100);
        tickTimer();
    }

    // 每 tick 用截止时间反算剩余，避免后台标签页被降频时"按 tick 数计时"变慢
    function tickTimer() {
        if (!gameActive || isInfiniteMode) return;
        const remaining = Math.max(0, (timerDeadline - Date.now()) / 1000);
        totalSeconds = remaining;
        gameTimerSpan.innerText = formatTime(remaining);
        if (remaining <= 0) {
            if (penaltyActive) {
                isTimeOutPending = true;
                return;
            }
            handleTimeOut();
        }
    }

    // 从后台切回前台时立刻校准一次
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) tickTimer();
    });

    function updateTimerDisplay() {
        gameTimerSpan.innerText = formatTime(totalSeconds);
    }

    // 本地存储可能因隐私模式/配额满/站点数据被禁而抛错，兜底避免中断游戏流程
    let storageAvailable = true;

    function normalizeRecords(records) {
        return (Array.isArray(records) ? records : [])
            .filter(r => r && typeof r === 'object')
            .slice(-HISTORY_LIMIT);
    }

    function saveHistoryToStorage() {
        try {
            const payload = { version: HISTORY_VERSION, records: historyRecords.slice(-HISTORY_LIMIT) };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        } catch (e) {
            if (storageAvailable) {
                storageAvailable = false;
                showMessage('本地存储不可用，本局记录仅保留在当前页面');
            }
        }
    }

    function loadHistoryFromStorage() {
        let records = [];
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            const parsed = stored ? JSON.parse(stored) : null;
            if (Array.isArray(parsed)) records = parsed;                        // 旧格式（v1 数组）
            else if (parsed && Array.isArray(parsed.records)) records = parsed.records;
        } catch (e) {
            records = [];
        }
        historyRecords = normalizeRecords(records);
        updateHistoryListDisplay();
    }

    closeRulesBtn.addEventListener('click', () => {
        rulesModal.style.display = 'none';
    });

    undoBtn.addEventListener('click', undo);
    undoFiveBtn.addEventListener('click', undoFive);
    clearPathBtn.addEventListener('click', clearPath);
    resetBoardBtn.addEventListener('click', resetBoard);
    submitGameBtn.addEventListener('click', submitPath);
    exitGameBtn.addEventListener('click', exitGame);
    closePreviewBtn.addEventListener('click', () => { previewModal.style.display = 'none'; });

    timeUpHistoryBtn.addEventListener('click', () => {
        timeUpModal.style.display = 'none';
        gameScreen.classList.add('hidden');
        mainMenu.classList.add('hidden');
        historyScreen.classList.remove('hidden');
        updateHistoryListDisplay();
    });

    timeUpBackBtn.addEventListener('click', () => {
        timeUpModal.style.display = 'none';
        gameScreen.classList.add('hidden');
        mainMenu.classList.remove('hidden');
    });
    
    // 键盘操作：方向键接路径、Q/E 上下层、Z 撤销、R 清空路径
    function moveByKeyboard(dr, dc) {
        if (!gameActive || penaltyActive) return;
        if (pathPositions.length === 0) {
            const startLayer = currentMode === 'easy' ? START.layer : START.layer + 5;
            tryMove(startLayer, START.r, START.c);
            return;
        }
        const last = pathPositions[pathPositions.length - 1];
        tryMove(last.layer, last.r + dr, last.c + dc);
    }

    function moveLayerByKeyboard(delta) {
        if (!gameActive || penaltyActive || pathPositions.length === 0) return;
        const last = pathPositions[pathPositions.length - 1];
        tryMove(last.layer + delta, last.r, last.c);
    }

    window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (previewModal.style.display === 'flex') previewModal.style.display = 'none';
            return;
        }
        if (!gameActive) return;
        if (e.ctrlKey || e.metaKey) {
            if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); undo(); }
            return;
        }
        switch (e.key) {
            case 'ArrowUp': e.preventDefault(); moveByKeyboard(-1, 0); break;
            case 'ArrowDown': e.preventDefault(); moveByKeyboard(1, 0); break;
            case 'ArrowLeft': e.preventDefault(); moveByKeyboard(0, -1); break;
            case 'ArrowRight': e.preventDefault(); moveByKeyboard(0, 1); break;
            case 'q': case 'Q': e.preventDefault(); moveLayerByKeyboard(-1); break;
            case 'e': case 'E': e.preventDefault(); moveLayerByKeyboard(1); break;
            case 'z': case 'Z': e.preventDefault(); undo(); break;
            case 'r': case 'R': e.preventDefault(); clearPath(); break;
        }
    });
    
    densitySlider.addEventListener('input', (e) => { density = e.target.value; densitySpan.innerText = density; });
    startBtn.addEventListener('click', () => difficultyModal.style.display = 'flex');
    easyModeBtn.addEventListener('click', () => { 
        difficultyModal.style.display = 'none'; 
        mainMenu.classList.add('hidden'); 
        gameScreen.classList.remove('hidden'); 
        newGame('easy', density, timeLimitMinutes, isInfiniteMode); 
    });
    hardModeBtn.addEventListener('click', () => { difficultyModal.style.display = 'none'; hardConfirmModal.style.display = 'flex'; });
    confirmHardBtn.addEventListener('click', () => { 
        hardConfirmModal.style.display = 'none'; 
        mainMenu.classList.add('hidden'); 
        gameScreen.classList.remove('hidden'); 
        newGame('hard', density, timeLimitMinutes, isInfiniteMode); 
    });
    cancelHardBtn.addEventListener('click', () => { hardConfirmModal.style.display = 'none'; difficultyModal.style.display = 'flex'; });
    viewHistoryBtn.addEventListener('click', () => { mainMenu.classList.add('hidden'); historyScreen.classList.remove('hidden'); updateHistoryListDisplay(); });
    viewRulesBtn.addEventListener('click', () => rulesModal.style.display = 'flex');
    backToMainBtn.addEventListener('click', () => { historyScreen.classList.add('hidden'); mainMenu.classList.remove('hidden'); });
    exportHistoryBtn.addEventListener('click', () => {
        if (historyRecords.length === 0) { showMessage('暂无历史记录'); return; }
        const payload = { version: HISTORY_VERSION, exportedAt: new Date().toISOString(), records: historyRecords };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `maze-history-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showMessage(`已导出 ${historyRecords.length} 条记录`);
    });
    window.addEventListener('click', (e) => {
        if (e.target === rulesModal) return;
        if (e.target === previewModal) previewModal.style.display = 'none';
        if (e.target === difficultyModal) difficultyModal.style.display = 'none';
        if (e.target === hardConfirmModal) hardConfirmModal.style.display = 'none';
    });
    
    loadHistoryFromStorage();
})();
