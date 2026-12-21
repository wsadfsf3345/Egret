import { useCallback, useEffect, useRef, useState } from 'react';
import { AlarmClock, BellRing, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import {
  formatClockTime,
  formatCountdown,
  nextAlarmTimestamp,
  parseCountdown,
} from '../lib/tools';
import { useAppStore } from '../store/useAppStore';
import { Modal } from './Modal';

type AlarmMode = 'countdown' | 'fixed';

function defaultFixedTime(): string {
  const date = new Date(Date.now() + 60_000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatClockDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'long',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleDateString();
  }
}

export function AlarmDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useAppStore((state) => state.toast);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [mode, setMode] = useState<AlarmMode>('countdown');
  const [minutesInput, setMinutesInput] = useState('5');
  const [secondsInput, setSecondsInput] = useState('0');
  const [fixedTime, setFixedTime] = useState(defaultFixedTime);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);
  const [totalMs, setTotalMs] = useState(0);
  const [running, setRunning] = useState(false);
  const [ringing, setRinging] = useState(false);
  const [targetLabel, setTargetLabel] = useState('');
  const audioRef = useRef<AudioContext | null>(null);

  const ensureAudio = useCallback((): void => {
    try {
      if (!audioRef.current) {
        const Ctor =
          window.AudioContext ??
          (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        audioRef.current = new Ctor();
      }
      if (audioRef.current.state === 'suspended') {
        void audioRef.current.resume().catch(() => undefined);
      }
    } catch {
      // Audio is optional; the in-app toast still alerts the user.
    }
  }, []);

  const beep = useCallback((): void => {
    try {
      ensureAudio();
      const context = audioRef.current;
      if (!context) return;
      const now = context.currentTime;
      [880, 660].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        const start = now + index * 0.22;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.2);
      });
    } catch {
      // Ignore audio errors in restricted environments.
    }
  }, [ensureAudio]);

  useEffect(() => {
    if (!open && !running && !ringing) return;
    setClockNow(Date.now());
    const id = window.setInterval(() => setClockNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [open, running, ringing]);

  useEffect(() => {
    if (!running || deadline === null) return;
    if (clockNow < deadline) return;
    setRunning(false);
    setDeadline(null);
    setRemainingMs(0);
    setRinging(true);
    toast('闹钟时间到！', 'warning');
  }, [clockNow, deadline, running, toast]);

  useEffect(() => {
    if (!ringing) return;
    beep();
    const id = window.setInterval(beep, 1600);
    return () => window.clearInterval(id);
  }, [ringing, beep]);

  useEffect(
    () => () => {
      const context = audioRef.current;
      audioRef.current = null;
      if (context) void context.close().catch(() => undefined);
    },
    [],
  );

  const displayRemaining = running && deadline !== null ? Math.max(0, deadline - clockNow) : remainingMs;
  const progress = totalMs > 0 && !ringing ? Math.max(0, Math.min(100, (displayRemaining / totalMs) * 100)) : 0;
  const statusText = ringing
    ? '响铃中'
    : running
      ? `${targetLabel || '闹钟'} · 计时中`
      : remainingMs > 0
        ? '已暂停'
        : '等待设置';

  const startCountdown = () => {
    if (running) return;
    const parsed = parseCountdown(minutesInput, secondsInput);
    if (parsed === null) {
      toast('请设置大于 0 的倒计时时间', 'warning');
      return;
    }
    ensureAudio();
    const now = Date.now();
    setClockNow(now);
    setRinging(false);
    setTotalMs(parsed);
    setRemainingMs(parsed);
    setTargetLabel('倒计时');
    setDeadline(now + parsed);
    setRunning(true);
  };

  const resumeCountdown = () => {
    if (running || remainingMs <= 0 || mode !== 'countdown') return;
    ensureAudio();
    const now = Date.now();
    setClockNow(now);
    setRinging(false);
    setDeadline(now + remainingMs);
    setRunning(true);
  };

  const pauseCountdown = () => {
    if (!running || deadline === null) return;
    setRemainingMs(Math.max(0, deadline - Date.now()));
    setDeadline(null);
    setRunning(false);
  };

  const resetAlarm = () => {
    setRunning(false);
    setRinging(false);
    setDeadline(null);
    setRemainingMs(0);
    setTotalMs(0);
    setTargetLabel('');
  };

  const stopRinging = () => {
    setRinging(false);
    setRemainingMs(0);
    setTotalMs(0);
    setTargetLabel('');
  };

  const setFixedAlarm = () => {
    const target = nextAlarmTimestamp(fixedTime, Date.now());
    if (target === null) {
      toast('请输入有效的闹钟时间（HH:MM 或 HH:MM:SS）', 'warning');
      return;
    }
    ensureAudio();
    const now = Date.now();
    const duration = target - now;
    setClockNow(now);
    setRinging(false);
    setTotalMs(duration);
    setRemainingMs(duration);
    setTargetLabel(`定点闹钟 ${fixedTime}`);
    setDeadline(target);
    setRunning(true);
  };

  const applyPreset = (minutes: number) => {
    if (running) return;
    setMinutesInput(String(minutes));
    setSecondsInput('0');
    setRemainingMs(0);
    setTotalMs(0);
    setTargetLabel('');
  };

  return (
    <Modal
      open={open}
      title="闹钟"
      subtitle="倒计时与定点提醒 · 关闭弹窗后仍会继续计时"
      icon={<AlarmClock size={15} />}
      onClose={onClose}
      width={520}
      className="tool-dialog alarm-dialog"
      footer={
        <>
          <span className="modal-footer-hint">
            <BellRing size={12} /> 响铃时通过应用内提示与提示音提醒，可随时停止。
          </span>
          <div className="toolbar-spacer" />
          <button type="button" className="btn" onClick={onClose}>
            关闭
          </button>
        </>
      }
    >
      <div className="alarm-body">
        <div className="alarm-clock">
          <div className="alarm-clock-time" data-alarm-clock>
            {formatClockTime(clockNow)}
          </div>
          <div className="alarm-clock-date">{formatClockDate(clockNow)}</div>
        </div>

        <div className="segmented alarm-mode-tabs" role="tablist" aria-label="闹钟模式">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'countdown'}
            className={mode === 'countdown' ? 'active' : ''}
            data-alarm-mode="countdown"
            onClick={() => setMode('countdown')}
          >
            <Timer size={12} /> 倒计时
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'fixed'}
            className={mode === 'fixed' ? 'active' : ''}
            data-alarm-mode="fixed"
            onClick={() => setMode('fixed')}
          >
            <AlarmClock size={12} /> 定点闹钟
          </button>
        </div>

        <div
          className={`alarm-display ${ringing ? 'ringing' : ''}`}
          data-alarm-display
          data-alarm-ringing={ringing ? 'true' : 'false'}
        >
          <div className="alarm-remaining" data-alarm-remaining>
            {formatCountdown(displayRemaining)}
          </div>
          <div className="alarm-status" data-alarm-status>
            <span className={`alarm-status-dot ${ringing ? 'ringing' : running ? 'running' : ''}`} />
            {statusText}
          </div>
          {running && deadline !== null && (
            <div className="alarm-target-note">将在 {formatClockTime(deadline)} 响铃</div>
          )}
          {!running && remainingMs > 0 && !ringing && (
            <div className="alarm-target-note">剩余 {formatCountdown(remainingMs)}</div>
          )}
          <div className="alarm-progress" aria-hidden="true">
            <div className="alarm-progress-bar" style={{ width: `${progress}%` }} />
          </div>
        </div>

        {ringing && (
          <div className="alarm-ringing-banner" role="alert">
            <BellRing size={15} />
            <span>闹钟响了！</span>
            <button type="button" className="btn btn-sm btn-danger" data-alarm-stop onClick={stopRinging}>
              停止响铃
            </button>
          </div>
        )}

        {mode === 'countdown' ? (
          <div className="alarm-panel">
            <div className="alarm-inputs">
              <label className="alarm-input-field">
                <span className="field-label">分钟</span>
                <input
                  type="number"
                  className="text-input alarm-number-input"
                  data-alarm-minutes
                  min={0}
                  max={999}
                  value={minutesInput}
                  disabled={running}
                  onChange={(event) => setMinutesInput(event.target.value)}
                />
              </label>
              <label className="alarm-input-field">
                <span className="field-label">秒</span>
                <input
                  type="number"
                  className="text-input alarm-number-input"
                  data-alarm-seconds
                  min={0}
                  max={59}
                  value={secondsInput}
                  disabled={running}
                  onChange={(event) => setSecondsInput(event.target.value)}
                />
              </label>
              <div className="alarm-presets">
                {[1, 5, 15, 30].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="alarm-preset"
                    data-alarm-preset={preset}
                    disabled={running}
                    onClick={() => applyPreset(preset)}
                  >
                    {preset} 分钟
                  </button>
                ))}
              </div>
            </div>
            <div className="alarm-actions">
              {running ? (
                <button type="button" className="btn btn-primary" data-alarm-pause onClick={pauseCountdown}>
                  <Pause size={12} /> 暂停
                </button>
              ) : remainingMs > 0 ? (
                <button type="button" className="btn btn-primary" data-alarm-start onClick={resumeCountdown}>
                  <Play size={12} /> 继续
                </button>
              ) : (
                <button type="button" className="btn btn-primary" data-alarm-start onClick={startCountdown}>
                  <Play size={12} /> 开始倒计时
                </button>
              )}
              <button
                type="button"
                className="btn"
                data-alarm-reset
                disabled={!running && remainingMs <= 0 && !ringing}
                onClick={resetAlarm}
              >
                <RotateCcw size={12} /> 重置
              </button>
            </div>
          </div>
        ) : (
          <div className="alarm-panel">
            <div className="alarm-inputs">
              <label className="alarm-input-field alarm-time-field">
                <span className="field-label">响铃时间（HH:MM 或 HH:MM:SS）</span>
                <input
                  type="time"
                  step={1}
                  className="text-input alarm-time-input"
                  data-alarm-time
                  value={fixedTime}
                  onChange={(event) => setFixedTime(event.target.value)}
                />
              </label>
              <div className="alarm-presets">
                <button type="button" className="alarm-preset" data-alarm-test-minute onClick={() => {
                  const date = new Date(Date.now() + 60_000);
                  const pad = (value: number) => String(value).padStart(2, '0');
                  setFixedTime(`${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`);
                }}>
                  1 分钟后
                </button>
              </div>
            </div>
            <div className="alarm-target-note">若所选时间已过，将自动顺延到明天同一时刻。</div>
            <div className="alarm-actions">
              <button type="button" className="btn btn-primary" data-alarm-fixed-set onClick={setFixedAlarm}>
                <AlarmClock size={12} /> 设置闹钟
              </button>
              <button
                type="button"
                className="btn"
                data-alarm-reset
                disabled={!running && remainingMs <= 0 && !ringing}
                onClick={resetAlarm}
              >
                <RotateCcw size={12} /> 取消
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
