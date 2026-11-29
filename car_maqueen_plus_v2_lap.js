// 마이크로비트 카 - 블루투스 조이스틱 조종 (마퀸 플러스 V2)
// ※ Maqueen Plus V2 확장은 블루투스랑 같이 못 써서, 확장 없이 모터를 직접 움직이는 버전이에요.
// MakeCode에서:
//  1) 확장(Extensions) → "bluetooth" 만 추가 (Maqueen Plus V2 확장은 추가하지 않기)
//  2) 톱니바퀴 → 프로젝트 설정 → "No Pairing Required: Anyone can connect via Bluetooth" 켜기
// 노트북에서는 W1.html 을 크롬으로 열어서 연결
// 결승선(검은 절연테이프) 위에 1초 이상 있으면 W1 에 "LAP" 을 보내서 도착 처리돼요

const MOTOR_ADDR = 0x10   // 마퀸 플러스 V2 모터 보드 주소
const LEFT_REG = 0x00     // 왼쪽 모터
const RIGHT_REG = 0x02    // 오른쪽 모터

let left = 0
let right = 0
let lastMsgTime = 0
let connected = false
let lastLapTime = -10000

bluetooth.startUartService()
stopAll()
basic.showIcon(IconNames.Square)  // 기다리는 중

bluetooth.onBluetoothConnected(function () {
    connected = true
    basic.showIcon(IconNames.Yes)
})

bluetooth.onBluetoothDisconnected(function () {
    connected = false
    left = 0
    right = 0
    stopAll()
    basic.showIcon(IconNames.No)
})

// 노트북이 "왼쪽,오른쪽" 을 -100 ~ 100 으로 보냄 (예: "70,70" = 직진)
bluetooth.onUartDataReceived(serial.delimiters(Delimiters.NewLine), function () {
    let msg = bluetooth.uartReadUntil(serial.delimiters(Delimiters.NewLine))
    let parts = msg.split(",")
    if (parts.length == 2) {
        left = parseInt(parts[0])
        right = parseInt(parts[1])
        lastMsgTime = input.runningTime()
        drive(left, right)
    }
})

// 안전장치: 1초 동안 명령이 안 오면 정지
basic.forever(function () {
    if (input.runningTime() - lastMsgTime > 1000 && (left != 0 || right != 0)) {
        left = 0
        right = 0
        stopAll()
    }
    basic.pause(100)
})

// ===== 모터 움직이기 =====
// 차가 반대로 가면 아래 두 줄의 true/false 를 바꾸기
let FLIP_LEFT = false
let FLIP_RIGHT = false

// 모터 하나에 방향(0 앞, 1 뒤)이랑 속도(0~255) 보내기
function motor(reg: number, v: number) {
    let speed = Math.min(255, Math.round(Math.abs(v) * 255 / 100))
    let buf = pins.createBuffer(3)
    buf[0] = reg
    buf[1] = v >= 0 ? 0 : 1
    buf[2] = speed
    pins.i2cWriteBuffer(MOTOR_ADDR, buf)
}

function stopAll() {
    motor(LEFT_REG, 0)
    motor(RIGHT_REG, 0)
}

function drive(l: number, r: number) {
    if (Math.abs(l) < 5 && Math.abs(r) < 5) {
        stopAll()
        return
    }
    motor(LEFT_REG, FLIP_LEFT ? -l : l)
    motor(RIGHT_REG, FLIP_RIGHT ? -r : r)
}

// ===== 결승선 감지 (바닥 라인 센서) =====
// 센서 5개 상태를 한 번에 읽기 (검은색이면 1)
//  L2=0x10, L1=0x08, M=0x04, R1=0x02, R2=0x01
function readLine(): number {
    pins.i2cWriteNumber(MOTOR_ADDR, 0x1D, NumberFormat.Int8LE)
    return pins.i2cReadNumber(MOTOR_ADDR, NumberFormat.UInt8LE)
}


let blackSince = -1   // 검은색을 밟기 시작한 시간 (-1 = 안 밟는 중)
let sent = false       // 이번에 밟고 있는 동안 이미 보냈는지

basic.forever(function () {
    let d = readLine()
    // 앞쪽 센서 3개(L1, M, R1) 중 2개 이상이 검은색 = 결승선 위
    let n = 0
    if ((d & 0x08) != 0) n += 1
    if ((d & 0x04) != 0) n += 1
    if ((d & 0x02) != 0) n += 1
    let now = input.runningTime()
    if (n >= 2) {
        if (blackSince < 0) blackSince = now
        // 결승선 위에 1초 이상 있어야 도착
        if (!sent && now - blackSince >= 1000 && now - lastLapTime > 3000) {
            sent = true
            lastLapTime = now
            if (connected) bluetooth.uartWriteString("LAP\n")
            // 확인용: 마이크로비트 화면에 잠깐 체크 표시
            basic.showIcon(IconNames.Yes, 0)
        }
    } else {
        blackSince = -1
        sent = false
    }
    basic.pause(10)
})
