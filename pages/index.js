import { useEffect, useState, useCallback } from 'react';
import Head from 'next/head';

const CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL;
const PROJECT_ID = process.env.NEXT_PUBLIC_NEST_PROJECT_ID;

const OAUTH_SCOPE = 'https://www.googleapis.com/auth/sdm.service';

function cToF(c) { return Math.round(c * 9 / 5 + 32); }
function fToC(f) { return (f - 32) * 5 / 9; }

const MODE_LABELS = { HEAT: 'Heat', COOL: 'Cool', HEATCOOL: 'Heat • Cool', OFF: 'Off' };
const MODE_COLORS = { HEAT: '#e07040', COOL: '#4090e0', HEATCOOL: '#9060d0', OFF: '#555' };

export default function Home() {
  const [accessToken, setAccessToken] = useState(null);
  const [refreshToken, setRefreshToken] = useState(null);
  const [devices, setDevices] = useState([]);
  const [selectedDevice, setSelectedDevice] = useState(null);
  const [traits, setTraits] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [setpointInput, setSetpointInput] = useState('');
  const [actionMsg, setActionMsg] = useState('');

  // Pick up tokens from URL after OAuth redirect
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const at = params.get('access_token');
    const rt = params.get('refresh_token');
    if (at) {
      setAccessToken(at);
      if (rt) setRefreshToken(rt);
      localStorage.setItem('nest_access_token', at);
      if (rt) localStorage.setItem('nest_refresh_token', rt);
      window.history.replaceState({}, '', '/');
    } else {
      const storedAt = localStorage.getItem('nest_access_token');
      const storedRt = localStorage.getItem('nest_refresh_token');
      if (storedAt) setAccessToken(storedAt);
      if (storedRt) setRefreshToken(storedRt);
    }
  }, []);

  const doRefresh = useCallback(async () => {
    if (!refreshToken) return null;
    const res = await fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    const data = await res.json();
    if (data.access_token) {
      setAccessToken(data.access_token);
      localStorage.setItem('nest_access_token', data.access_token);
      return data.access_token;
    }
    return null;
  }, [refreshToken]);

  const apiFetch = useCallback(async (url, options = {}, token = accessToken) => {
    let res = await fetch(url, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${token}` },
    });
    if (res.status === 401) {
      const newToken = await doRefresh();
      if (newToken) {
        res = await fetch(url, {
          ...options,
          headers: { ...options.headers, Authorization: `Bearer ${newToken}` },
        });
      }
    }
    return res;
  }, [accessToken, doRefresh]);

  const loadDevices = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch('/api/thermostat');
      const data = await res.json();
      if (data.devices) {
        const thermostats = data.devices.filter(d =>
          d.type === 'sdm.devices.types.THERMOSTAT'
        );
        setDevices(thermostats);
        if (thermostats.length > 0) setSelectedDevice(thermostats[0]);
      } else {
        setError(data.error?.message || 'Failed to load devices');
      }
    } catch (e) {
      setError('Network error loading devices');
    }
    setLoading(false);
  }, [accessToken, apiFetch]);

  useEffect(() => { loadDevices(); }, [loadDevices]);

  useEffect(() => {
    if (selectedDevice) {
      setTraits(selectedDevice.traits);
      const mode = selectedDevice.traits?.['sdm.devices.traits.ThermostatMode']?.mode;
      const heat = selectedDevice.traits?.['sdm.devices.traits.ThermostatTemperatureSetpoint']?.heatCelsius;
      const cool = selectedDevice.traits?.['sdm.devices.traits.ThermostatTemperatureSetpoint']?.coolCelsius;
      if (mode === 'HEAT' && heat) setSetpointInput(String(cToF(heat)));
      else if (mode === 'COOL' && cool) setSetpointInput(String(cToF(cool)));
    }
  }, [selectedDevice]);

  function handleLogin() {
    const params = new URLSearchParams({
      client_id: CLIENT_ID,
      redirect_uri: `${BASE_URL}/api/auth/callback`,
      response_type: 'code',
      scope: OAUTH_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
    });
    window.location.href = `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }

  function handleLogout() {
    localStorage.removeItem('nest_access_token');
    localStorage.removeItem('nest_refresh_token');
    setAccessToken(null);
    setRefreshToken(null);
    setDevices([]);
    setSelectedDevice(null);
    setTraits(null);
  }

  async function sendCommand(command, params) {
    if (!selectedDevice) return;
    setActionMsg('');
    const deviceId = selectedDevice.name.split('/').pop();
    const res = await apiFetch('/api/thermostat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceId, command, params }),
    });
    const data = await res.json();
    if (res.ok) {
      setActionMsg('✓ Done');
      setTimeout(() => { setActionMsg(''); loadDevices(); }, 1500);
    } else {
      setActionMsg('✗ ' + (data.error?.message || 'Command failed'));
    }
  }

  async function setMode(mode) {
    await sendCommand('sdm.devices.commands.ThermostatMode.SetMode', { mode });
  }

  async function setTemp() {
    const mode = traits?.['sdm.devices.traits.ThermostatMode']?.mode;
    const f = parseFloat(setpointInput);
    if (isNaN(f)) return;
    const c = fToC(f);
    if (mode === 'HEAT') {
      await sendCommand('sdm.devices.commands.ThermostatTemperatureSetpoint.SetHeat', { heatCelsius: c });
    } else if (mode === 'COOL') {
      await sendCommand('sdm.devices.commands.ThermostatTemperatureSetpoint.SetCool', { coolCelsius: c });
    }
  }

  // Derived display values
  const ambientC = traits?.['sdm.devices.traits.Temperature']?.ambientTemperatureCelsius;
  const ambientF = ambientC != null ? cToF(ambientC) : null;
  const humidity = traits?.['sdm.devices.traits.Humidity']?.ambientHumidityPercent;
  const mode = traits?.['sdm.devices.traits.ThermostatMode']?.mode;
  const hvacStatus = traits?.['sdm.devices.traits.ThermostatHvac']?.status;
  const heatC = traits?.['sdm.devices.traits.ThermostatTemperatureSetpoint']?.heatCelsius;
  const coolC = traits?.['sdm.devices.traits.ThermostatTemperatureSetpoint']?.coolCelsius;
  const setpointF = mode === 'HEAT' && heatC ? cToF(heatC) : mode === 'COOL' && coolC ? cToF(coolC) : null;

  const modeColor = MODE_COLORS[mode] || '#888';

  return (
    <>
      <Head>
        <title>Nest Controller</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&family=DM+Sans:wght@300;400;500&display=swap" rel="stylesheet" />
      </Head>

      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        :root {
          --bg: #0e0f11;
          --surface: #17191d;
          --surface2: #1f2228;
          --border: #2a2d35;
          --text: #e8eaf0;
          --muted: #6b7080;
          --accent: ${modeColor};
          --radius: 16px;
          --font-mono: 'DM Mono', monospace;
          --font-sans: 'DM Sans', sans-serif;
        }

        body {
          background: var(--bg);
          color: var(--text);
          font-family: var(--font-sans);
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 24px;
        }

        .app { width: 100%; max-width: 420px; }

        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 32px;
        }

        .logo {
          font-family: var(--font-mono);
          font-size: 13px;
          letter-spacing: 0.12em;
          color: var(--muted);
          text-transform: uppercase;
        }

        .logout-btn {
          background: none;
          border: 1px solid var(--border);
          color: var(--muted);
          font-family: var(--font-mono);
          font-size: 11px;
          padding: 6px 12px;
          border-radius: 8px;
          cursor: pointer;
          letter-spacing: 0.08em;
          transition: all 0.2s;
        }
        .logout-btn:hover { border-color: var(--muted); color: var(--text); }

        /* Login screen */
        .login-card {
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: var(--radius);
          padding: 48px 32px;
          text-align: center;
        }
        .login-card h1 {
          font-size: 22px;
          font-weight: 400;
          margin-bottom: 8px;
          letter-spacing: -0.02em;
        }
        .login-card p {
          color: var(--muted);
          font-size: 14px;
          margin-bottom: 32px;
          line-height: 1.6;
        }
        .login-btn {
          background: var(--text);
          color: var(--bg);
          border: none;
          font-family: var(--font-sans);
          font-size: 14px;
          font-weight: 500;
          padding: 14px 28px;
          border-radius: 12px;
          cursor: pointer;
          width: 100%;
          transition: opacity 0.2s;
        }
        .login-btn:hover { opacity: 0.88; }

        /* Thermostat card */
        .therm-card {
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: var(--radius);
          overflow: hidden;
        }

        .temp-display {
          padding: 40px 32px 32px;
          text-align: center;
          border-bottom: 1px solid var(--border);
          position: relative;
        }

        .ambient-temp {
          font-family: var(--font-mono);
          font-size: 80px;
          font-weight: 300;
          line-height: 1;
          letter-spacing: -0.04em;
          color: var(--text);
        }

        .ambient-unit {
          font-size: 32px;
          color: var(--muted);
          vertical-align: super;
          font-size: 28px;
        }

        .meta-row {
          display: flex;
          justify-content: center;
          gap: 20px;
          margin-top: 14px;
        }

        .meta-item {
          font-family: var(--font-mono);
          font-size: 12px;
          color: var(--muted);
          letter-spacing: 0.06em;
        }

        .meta-item span {
          color: var(--text);
          margin-left: 4px;
        }

        .hvac-dot {
          display: inline-block;
          width: 7px;
          height: 7px;
          border-radius: 50%;
          margin-right: 6px;
          background: var(--accent);
          animation: ${hvacStatus === 'OFF' ? 'none' : 'pulse 2s infinite'};
        }

        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }

        /* Mode selector */
        .section { padding: 24px 24px; border-bottom: 1px solid var(--border); }
        .section:last-child { border-bottom: none; }

        .section-label {
          font-family: var(--font-mono);
          font-size: 10px;
          letter-spacing: 0.14em;
          color: var(--muted);
          text-transform: uppercase;
          margin-bottom: 14px;
        }

        .mode-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }

        .mode-btn {
          background: var(--surface2);
          border: 1px solid var(--border);
          color: var(--muted);
          font-family: var(--font-mono);
          font-size: 11px;
          padding: 12px 4px;
          border-radius: 10px;
          cursor: pointer;
          transition: all 0.18s;
          letter-spacing: 0.04em;
          text-align: center;
        }

        .mode-btn:hover { border-color: var(--muted); color: var(--text); }

        .mode-btn.active {
          background: var(--accent)18;
          border-color: var(--accent);
          color: var(--accent);
        }

        /* Setpoint */
        .setpoint-row {
          display: flex;
          gap: 10px;
          align-items: center;
        }

        .setpoint-input {
          flex: 1;
          background: var(--surface2);
          border: 1px solid var(--border);
          border-radius: 10px;
          color: var(--text);
          font-family: var(--font-mono);
          font-size: 20px;
          padding: 14px 16px;
          outline: none;
          transition: border-color 0.18s;
          text-align: center;
        }
        .setpoint-input:focus { border-color: var(--accent); }

        .set-btn {
          background: var(--accent);
          border: none;
          color: #fff;
          font-family: var(--font-mono);
          font-size: 12px;
          font-weight: 500;
          padding: 14px 20px;
          border-radius: 10px;
          cursor: pointer;
          letter-spacing: 0.06em;
          transition: opacity 0.18s;
          white-space: nowrap;
        }
        .set-btn:hover { opacity: 0.85; }
        .set-btn:disabled { opacity: 0.4; cursor: not-allowed; }

        .setpoint-hint {
          font-family: var(--font-mono);
          font-size: 11px;
          color: var(--muted);
          margin-top: 10px;
        }

        .action-msg {
          font-family: var(--font-mono);
          font-size: 12px;
          color: var(--accent);
          text-align: center;
          margin-top: 12px;
          min-height: 18px;
          letter-spacing: 0.06em;
        }

        /* Device selector */
        .device-select {
          width: 100%;
          background: var(--surface2);
          border: 1px solid var(--border);
          border-radius: 10px;
          color: var(--text);
          font-family: var(--font-mono);
          font-size: 13px;
          padding: 12px 14px;
          outline: none;
          cursor: pointer;
          appearance: none;
        }

        .error { color: #e05060; font-family: var(--font-mono); font-size: 13px; padding: 16px; text-align: center; }
        .loading { color: var(--muted); font-family: var(--font-mono); font-size: 13px; text-align: center; padding: 40px; letter-spacing: 0.08em; }

        .refresh-btn {
          background: none;
          border: none;
          color: var(--muted);
          cursor: pointer;
          font-size: 16px;
          padding: 4px;
          transition: color 0.18s;
        }
        .refresh-btn:hover { color: var(--text); }
      `}</style>

      <div className="app">
        {!accessToken ? (
          <div className="login-card">
            <p className="logo" style={{ marginBottom: 24 }}>Nest Controller</p>
            <h1>Control your<br />thermostat</h1>
            <p>Sign in with the Google account<br />linked to your Nest thermostat.</p>
            <button className="login-btn" onClick={handleLogin}>Sign in with Google</button>
          </div>
        ) : (
          <>
            <div className="header">
              <span className="logo">Nest Controller</span>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button className="refresh-btn" onClick={loadDevices} title="Refresh">↻</button>
                <button className="logout-btn" onClick={handleLogout}>Sign out</button>
              </div>
            </div>

            {loading && <div className="loading">Loading devices...</div>}
            {error && <div className="error">{error}</div>}

            {!loading && !error && devices.length === 0 && (
              <div className="error">No thermostats found on this account.</div>
            )}

            {devices.length > 0 && (
              <div className="therm-card">

                {/* Device picker */}
                {devices.length > 1 && (
                  <div className="section">
                    <div className="section-label">Device</div>
                    <select
                      className="device-select"
                      value={selectedDevice?.name || ''}
                      onChange={e => setSelectedDevice(devices.find(d => d.name === e.target.value))}
                    >
                      {devices.map(d => (
                        <option key={d.name} value={d.name}>
                          {d.traits?.['sdm.devices.traits.Info']?.customName || d.name.split('/').pop()}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Temperature display */}
                {traits && (
                  <div className="temp-display">
                    <div className="ambient-temp">
                      {ambientF ?? '--'}<span className="ambient-unit">°F</span>
                    </div>
                    <div className="meta-row">
                      {humidity != null && (
                        <span className="meta-item">Humidity<span>{humidity}%</span></span>
                      )}
                      {hvacStatus && (
                        <span className="meta-item">
                          <span className="hvac-dot" />
                          {hvacStatus === 'OFF' ? 'Idle' : hvacStatus}
                        </span>
                      )}
                      {setpointF && (
                        <span className="meta-item">Set to<span>{setpointF}°F</span></span>
                      )}
                    </div>
                  </div>
                )}

                {/* Mode */}
                <div className="section">
                  <div className="section-label">Mode</div>
                  <div className="mode-grid">
                    {['HEAT', 'COOL', 'HEATCOOL', 'OFF'].map(m => (
                      <button
                        key={m}
                        className={`mode-btn ${mode === m ? 'active' : ''}`}
                        onClick={() => setMode(m)}
                      >
                        {MODE_LABELS[m]}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Setpoint */}
                {mode && mode !== 'OFF' && mode !== 'HEATCOOL' && (
                  <div className="section">
                    <div className="section-label">
                      {mode === 'HEAT' ? 'Heat to' : 'Cool to'} (°F)
                    </div>
                    <div className="setpoint-row">
                      <input
                        className="setpoint-input"
                        type="number"
                        value={setpointInput}
                        onChange={e => setSetpointInput(e.target.value)}
                        placeholder="72"
                        min="50"
                        max="90"
                      />
                      <button className="set-btn" onClick={setTemp}>Set</button>
                    </div>
                    {actionMsg && <div className="action-msg">{actionMsg}</div>}
                  </div>
                )}

                {mode === 'HEATCOOL' && (
                  <div className="section">
                    <div style={{ color: 'var(--muted)', fontFamily: 'var(--font-mono)', fontSize: 12, textAlign: 'center' }}>
                      Heat•Cool range is managed on the thermostat directly.
                    </div>
                    {actionMsg && <div className="action-msg">{actionMsg}</div>}
                  </div>
                )}

              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
