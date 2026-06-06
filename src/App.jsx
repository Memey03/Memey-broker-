// CARA DEPLOY KE VERCEL:
// 1. npm create vite@latest iot-dashboard -- --template react
// 2. cd iot-dashboard
// 3. npm install mqtt lucide-react
// 4. Ganti src/App.jsx dengan file ini
// 5. Buat vite.config.js dengan isi:
//    import { defineConfig } from 'vite'
//    import react from '@vitejs/plugin-react'
//    export default defineConfig({
//      plugins: [react()],
//      optimizeDeps: { include: ['mqtt'] },
//      define: { global: 'globalThis' }
//    })
// 6. npm run build
// 7. vercel deploy â€” atau push ke GitHub lalu connect di vercel.com

import React, { useState, useEffect, useRef, useCallback } from 'react';
import mqtt from 'mqtt';
import { Thermometer, Droplets, Mic, MicOff, Power, Lightbulb, Zap, StopCircle, Radio, Activity } from 'lucide-react';

export default function App() {
  const mqttClients = useRef({ broker1: null, broker2: null, broker3: null });
  const [brokerStatus, setBrokerStatus] = useState({
    broker1: 'disconnected',
    broker2: 'disconnected',
    broker3: 'disconnected'
  });
  
  const [relayState, setRelayState] = useState([false, false, false, false]);
  const [sensor, setSensor] = useState({ suhu: '--', kelembapan: '--' });
  const [logs, setLogs] = useState([]);
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceStatus, setVoiceStatus] = useState('Siap');
  const [sensorPulse, setSensorPulse] = useState(false);

  const logsEndRef = useRef(null);
  const recognitionRef = useRef(null);

  // Helper untuk log
  const addLog = useCallback((msg) => {
    const time = new Date().toLocaleTimeString('id-ID');
    setLogs((prev) => [...prev, `[${time}] ${msg}`].slice(-50));
  }, []);

  // TTS feedback
  const speak = useCallback((text) => {
    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'id-ID';
      window.speechSynthesis.speak(utterance);
    }
  }, []);

  // Publish ke semua broker
  const publishAll = useCallback((payload) => {
    const topic = 'esp32/relay/cmd';
    let sentToAny = false;
    
    Object.entries(mqttClients.current).forEach(([brokerId, client]) => {
      if (client && client.connected) {
        client.publish(topic, payload);
        sentToAny = true;
      }
    });

    if (sentToAny) {
      addLog(`Perintah: ${payload} dikirim ke broker yang terhubung`);
      // Update state lokal untuk animasi
      if (payload === 'ON') setRelayState([true, true, true, true]);
      else if (payload === 'OFF') setRelayState([false, false, false, false]);
      else if (payload.startsWith('R') && payload.includes(':')) {
        const parts = payload.split(':');
        if (parts.length === 2) {
          const idx = parseInt(parts[0].replace('R', '')) - 1;
          const status = parts[1] === 'ON';
          if (idx >= 0 && idx < 4) {
            setRelayState(prev => {
              const newSt = [...prev];
              newSt[idx] = status;
              return newSt;
            });
          }
        }
      }
    } else {
      addLog(`Gagal mengirim: Tidak ada broker yang terhubung!`);
    }
  }, [addLog]);

  // Voice command parsing
  const processCommand = useCallback((cmd) => {
    const lowCmd = cmd.toLowerCase();
    addLog(`Voice: '${cmd}'`);
    
    let handled = false;
    
    if (lowCmd.includes('hidupkan lampu satu') || lowCmd.includes('nyalakan lampu 1')) {
      publishAll('R1:ON'); speak('Lampu satu dinyalakan'); handled = true;
    } else if (lowCmd.includes('matikan lampu satu') || lowCmd.includes('lampu 1 mati') || lowCmd.includes('lampu satu mati')) {
      publishAll('R1:OFF'); speak('Lampu satu dimatikan'); handled = true;
    } else if (lowCmd.includes('hidupkan lampu dua') || lowCmd.includes('nyalakan lampu 2')) {
      publishAll('R2:ON'); speak('Lampu dua dinyalakan'); handled = true;
    } else if (lowCmd.includes('matikan lampu dua') || lowCmd.includes('lampu 2 mati') || lowCmd.includes('lampu dua mati')) {
      publishAll('R2:OFF'); speak('Lampu dua dimatikan'); handled = true;
    } else if (lowCmd.includes('hidupkan lampu tiga') || lowCmd.includes('nyalakan lampu 3')) {
      publishAll('R3:ON'); speak('Lampu tiga dinyalakan'); handled = true;
    } else if (lowCmd.includes('matikan lampu tiga') || lowCmd.includes('lampu 3 mati') || lowCmd.includes('lampu tiga mati')) {
      publishAll('R3:OFF'); speak('Lampu tiga dimatikan'); handled = true;
    } else if (lowCmd.includes('hidupkan lampu empat') || lowCmd.includes('nyalakan lampu 4')) {
      publishAll('R4:ON'); speak('Lampu empat dinyalakan'); handled = true;
    } else if (lowCmd.includes('matikan lampu empat') || lowCmd.includes('lampu 4 mati') || lowCmd.includes('lampu empat mati')) {
      publishAll('R4:OFF'); speak('Lampu empat dimatikan'); handled = true;
    } else if (lowCmd.includes('semua nyala') || lowCmd.includes('hidupkan semua')) {
      publishAll('ON'); speak('Semua lampu dinyalakan'); handled = true;
    } else if (lowCmd.includes('semua mati') || lowCmd.includes('matikan semua')) {
      publishAll('OFF'); speak('Semua lampu dimatikan'); handled = true;
    } else if (lowCmd.includes('pola satu') || lowCmd.includes('pola lampu satu')) {
      publishAll('POLA1'); speak('Pola satu diaktifkan'); handled = true;
    } else if (lowCmd.includes('pola dua') || lowCmd.includes('pola lampu dua')) {
      publishAll('POLA2'); speak('Pola dua diaktifkan'); handled = true;
    } else if (lowCmd.includes('stop pola') || lowCmd.includes('hentikan pola')) {
      publishAll('STOP'); speak('Pola dihentikan'); handled = true;
    } else if (lowCmd.includes('info suhu') || lowCmd.includes('berapa suhu')) {
      const su = sensor.suhu !== '--' ? sensor.suhu : 'tidak diketahui';
      const ke = sensor.kelembapan !== '--' ? sensor.kelembapan : 'tidak diketahui';
      speak(`Suhu saat ini ${su} derajat celsius, kelembapan ${ke} persen`);
      handled = true;
    }

    if (!handled) {
      speak('Perintah tidak dikenali');
      addLog(`Perintah suara tidak dikenali: '${cmd}'`);
    }
  }, [publishAll, sensor, addLog, speak]);

  // Setup Web Speech API
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.lang = 'id-ID';
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceStatus('Mendengarkan...');
      };

      recognition.onresult = (event) => {
        const current = event.resultIndex;
        const resultTranscript = event.results[current][0].transcript;
        setTranscript(resultTranscript);
        setVoiceStatus('Memproses...');
        processCommand(resultTranscript);
      };

      recognition.onerror = (event) => {
        console.error('Speech recognition error', event.error);
        setIsListening(false);
        setVoiceStatus('Gagal, coba lagi');
        setTimeout(() => setVoiceStatus('Siap'), 2000);
      };

      recognition.onend = () => {
        setIsListening(false);
        setVoiceStatus(prev => prev === 'Memproses...' ? prev : 'Siap');
        setTimeout(() => setVoiceStatus('Siap'), 2000);
      };

      recognitionRef.current = recognition;
    } else {
      setVoiceStatus('Browser tidak mendukung Voice Command');
    }
  }, [processCommand]);

  const toggleListen = () => {
    if (isListening) {
      recognitionRef.current?.stop();
    } else {
      setTranscript('');
      try {
        recognitionRef.current?.start();
      } catch (e) {
        console.error(e);
      }
    }
  };

  // Setup MQTT
  useEffect(() => {
    const genClientId = (prefix) => prefix + Math.random().toString(36).substr(2, 9);
    
    const brokersConfig = [
      { id: 'broker1', url: 'wss://test.mosquitto.org:8081', options: { clientId: genClientId('web_b1_') } },
      { id: 'broker2', url: 'ws://broker.mqtt.cool:8083', options: { clientId: genClientId('web_b2_') } }, // Sesuai spek (catatan: ws:// bisa diblok di HTTPS)
      { 
        id: 'broker3', 
        url: 'wss://mqtt.flespi.io:443', 
        options: { 
          clientId: genClientId('web_b3_'), 
          username: 'r6urKWnSiwA8lUQIq9mYKxWd9g7ktNWGfZIJU1h1CyS3IOqbeCDtSrfD9WIXyAKA',
          password: ''
        } 
      }
    ];

    brokersConfig.forEach(config => {
      setBrokerStatus(prev => ({ ...prev, [config.id]: 'connecting' }));
      
      let client;
      try {
        client = mqtt.connect(config.url, config.options);
        mqttClients.current[config.id] = client;

        client.on('connect', () => {
          setBrokerStatus(prev => ({ ...prev, [config.id]: 'connected' }));
          addLog(`${config.id} terhubung`);
          client.subscribe('esp32/sensor/status', (err) => {
            if (!err) addLog(`${config.id} subscribe esp32/sensor/status`);
          });
        });

        client.on('reconnect', () => {
          setBrokerStatus(prev => ({ ...prev, [config.id]: 'connecting' }));
        });

        client.on('error', (err) => {
          console.error(`MQTT Error ${config.id}:`, err);
          // addLog(`Error ${config.id}: ${err.message}`);
        });

        client.on('close', () => {
          setBrokerStatus(prev => ({ ...prev, [config.id]: 'disconnected' }));
        });

        client.on('message', (topic, message) => {
          if (topic === 'esp32/sensor/status') {
            try {
              const data = JSON.parse(message.toString());
              if (data.suhu !== undefined && data.kelembapan !== undefined) {
                setSensor({ suhu: data.suhu, kelembapan: data.kelembapan });
                setSensorPulse(true);
                setTimeout(() => setSensorPulse(false), 500);
              }
            } catch (e) {
              console.error('Failed to parse message', e);
            }
          }
        });
      } catch (e) {
        setBrokerStatus(prev => ({ ...prev, [config.id]: 'disconnected' }));
        addLog(`Gagal inisialisasi ${config.id}`);
      }
    });

    return () => {
      Object.values(mqttClients.current).forEach(client => {
        if (client) client.end(true);
      });
    };
  }, [addLog]);

  // Auto-scroll logs
  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs]);

  // UI Helpers
  const getStatusColor = (status) => {
    switch (status) {
      case 'connected': return 'bg-green-400';
      case 'connecting': return 'bg-yellow-400';
      default: return 'bg-red-400';
    }
  };

  return (
    <div className="flex flex-col min-h-screen lg:h-screen w-full bg-[#F0F4F8] text-slate-800 font-sans overflow-hidden">
      {/* HEADER */}
      <header className="bg-blue-600 text-white p-4 flex justify-between items-center shadow-lg shrink-0">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">IoT Control Dashboard</h1>
          <p className="text-blue-100 text-xs font-medium uppercase tracking-wider">Multi-Broker MQTT System</p>
        </div>
        <div className="flex gap-2 md:gap-3">
            {['broker1', 'broker2', 'broker3'].map((id, idx) => {
              const names = ['MOSQUITTO', 'MQTT.COOL', 'FLESPI'];
              return (
              <div key={id} className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-lg px-2 py-1 md:px-3 md:py-1 flex items-center gap-2 transition-all duration-300">
                <span className={`w-2 h-2 rounded-full ${getStatusColor(brokerStatus[id])} shadow`}></span>
                <span className="text-[10px] font-semibold hidden md:inline">{names[idx]}</span>
              </div>
            )})}
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex flex-col lg:flex-row flex-1 p-4 gap-4 overflow-y-auto lg:overflow-hidden max-w-[1200px] mx-auto w-full">
        
        {/* LEFT COLUMN: SENSORS & CONTROLS */}
        <div className="flex flex-col gap-4 w-full lg:w-3/5 lg:overflow-y-auto pb-4 shrink-0">
          
          {/* SENSOR CARDS */}
          <div className="grid grid-cols-2 gap-4 shrink-0">
            <div className={`bg-white p-4 rounded-xl shadow-md border border-blue-100 flex items-center gap-4 transition-all duration-300 ${sensorPulse ? 'ring-2 ring-blue-300 bg-blue-50 transform scale-[1.02]' : ''}`}>
              <div className="bg-blue-100 p-3 rounded-full shrink-0">
                <Thermometer className="w-8 h-8 text-blue-600" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] md:text-xs font-bold text-slate-400 uppercase truncate">Suhu Ruangan</p>
                <h2 className="text-2xl md:text-3xl font-black text-slate-800 truncate">{sensor.suhu} <span className="text-sm md:text-lg text-slate-400 font-normal">°C</span></h2>
              </div>
            </div>
            <div className={`bg-white p-4 rounded-xl shadow-md border border-blue-100 flex items-center gap-4 transition-all duration-300 ${sensorPulse ? 'ring-2 ring-blue-300 bg-blue-50 transform scale-[1.02]' : ''}`}>
              <div className="bg-blue-100 p-3 rounded-full shrink-0">
                <Droplets className="w-8 h-8 text-blue-600" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] md:text-xs font-bold text-slate-400 uppercase truncate">Kelembapan</p>
                <h2 className="text-2xl md:text-3xl font-black text-slate-800 truncate">{sensor.kelembapan} <span className="text-sm md:text-lg text-slate-400 font-normal">%</span></h2>
              </div>
            </div>
          </div>

          {/* RELAY GRID */}
          <div className="grid grid-cols-2 grid-rows-2 gap-4 lg:flex-1 shrink-0">
            {[0, 1, 2, 3].map((idx) => {
              const isActive = relayState[idx];
              return (
                <button 
                  key={idx}
                  onClick={() => publishAll(`R${idx+1}:${isActive ? 'OFF' : 'ON'}`)}
                  className={`relative p-5 rounded-xl border-2 transition-all duration-300 shadow-md flex flex-col justify-between outline-none focus:ring-4 focus:ring-blue-100 text-left min-h-[120px]
                    ${isActive ? 'bg-blue-50 border-blue-600 scale-[1.02]' : 'bg-white border-slate-200 hover:border-slate-300'}`}
                >
                  <span className={`absolute top-3 right-3 text-[10px] font-bold uppercase tracking-tighter ${isActive ? 'text-blue-600' : 'text-slate-400'}`}>
                    Status: {isActive ? 'Aktif' : 'Mati'}
                  </span>
                  <h3 className="font-bold text-lg mt-2 text-slate-800">Lampu {idx + 1}</h3>
                  <div className="flex w-full justify-end mt-2">
                    <div className={`w-14 h-8 rounded-full flex items-center px-1 transition-colors ${isActive ? 'bg-blue-600' : 'bg-slate-200'}`}>
                      <div className={`w-6 h-6 bg-white rounded-full shadow-md transition-transform ${isActive ? 'translate-x-6' : 'translate-x-0'}`}></div>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          {/* PATTERN CONTROLS */}
          <div className="bg-white p-4 rounded-xl shadow-md border border-blue-100 shrink-0 mt-auto">
            <h3 className="text-xs font-bold text-slate-400 uppercase mb-3">Pola & Kontrol Massal</h3>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => publishAll('POLA1')} className="px-3 py-2 md:px-4 bg-blue-600 text-white rounded-lg text-xs md:text-sm font-semibold hover:bg-blue-700 active:scale-95 transition-all">POLA 1: Chase</button>
              <button onClick={() => publishAll('POLA2')} className="px-3 py-2 md:px-4 bg-blue-600 text-white rounded-lg text-xs md:text-sm font-semibold hover:bg-blue-700 active:scale-95 transition-all">POLA 2: Strobe</button>
              <button onClick={() => publishAll('STOP')} className="px-3 py-2 md:px-4 bg-red-100 text-red-600 rounded-lg text-xs md:text-sm font-bold border border-red-200 uppercase tracking-wider hover:bg-red-200 active:scale-95 transition-all">Stop</button>
              <button onClick={() => publishAll('ON')} className="px-3 py-2 md:px-4 bg-slate-800 text-white rounded-lg text-xs md:text-sm font-semibold hover:bg-slate-700 ml-auto active:scale-95 transition-all">SEMUA NYALA</button>
              <button onClick={() => publishAll('OFF')} className="px-3 py-2 md:px-4 bg-slate-200 text-slate-600 rounded-lg text-xs md:text-sm font-semibold hover:bg-slate-300 active:scale-95 transition-all">SEMUA MATI</button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: VOICE & LOGS */}
        <div className="flex flex-col gap-4 w-full lg:w-2/5 lg:overflow-hidden shrink-0 pb-4 lg:pb-0">
          
          {/* VOICE COMMAND PANEL */}
          <div className="bg-white p-6 rounded-xl shadow-md border border-blue-100 flex flex-col items-center justify-center gap-4 shrink-0 min-h-[160px] md:min-h-[200px]">
            <div className="relative">
              {isListening && <div className="absolute inset-0 bg-red-400 rounded-full animate-ping opacity-20 scale-150"></div>}
              <button 
                onClick={toggleListen}
                className={`relative w-16 h-16 md:w-20 md:h-20 rounded-full shadow-lg flex items-center justify-center text-white border-4 border-white transition-all outline-none
                  ${isListening ? 'bg-red-500 shadow-red-200 transform scale-110' : 'bg-blue-500 shadow-blue-200 hover:scale-105'}`}
              >
                {isListening ? <Mic className="w-8 h-8 md:w-10 md:h-10" /> : <MicOff className="w-8 h-8 md:w-10 md:h-10" />}
              </button>
            </div>
            <div className="text-center w-full">
              <p className={`font-bold text-xs md:text-sm mb-2 uppercase tracking-widest ${isListening ? 'text-red-500 animate-pulse' : 'text-slate-400'}`}>
                {voiceStatus}
              </p>
              {transcript && (
                <div className="bg-slate-50 border border-slate-200 p-3 rounded-lg w-full max-w-xs mx-auto">
                  <p className="text-slate-600 italic text-sm">"{transcript}"</p>
                </div>
              )}
            </div>
          </div>

          {/* LOG PANEL */}
          <div className="bg-slate-50 rounded-xl border border-slate-200 flex flex-col flex-1 overflow-hidden min-h-[250px] md:min-h-[300px]">
            <div className="bg-slate-200 px-4 py-2 flex justify-between items-center shrink-0">
              <span className="text-[10px] font-bold text-slate-600 uppercase tracking-widest flex items-center gap-2"><Activity size={14} className="text-slate-500"/> Log Aktivitas System</span>
              <span className="text-[10px] bg-slate-400 text-white px-2 py-0.5 rounded-full animate-pulse">LIVE</span>
            </div>
            <div className="p-4 flex flex-col gap-2 font-mono text-[11px] text-slate-600 overflow-y-auto flex-1">
              {logs.length === 0 ? (
                <div className="text-slate-400 text-center mt-6">Belum ada aktivitas</div>
              ) : (
                logs.map((log, idx) => {
                  const lowerLog = log.toLowerCase();
                  const isError = lowerLog.includes('gagal') || lowerLog.includes('error');
                  const isVoice = lowerLog.includes('voice:');
                  const isCommand = lowerLog.includes('perintah:');
                  const isSensor = lowerLog.includes('sensor:');
                  
                  let textColor = 'text-slate-600';
                  if (isError) textColor = 'text-red-600 font-bold';
                  else if (isSensor) textColor = 'text-blue-500 font-bold';
                  else if (isCommand) textColor = 'text-slate-800';
                  else if (isVoice) textColor = 'text-indigo-600 italic';
                  else if (lowerLog.includes('terhubung')) textColor = 'text-green-600 font-bold';
                  
                  return (
                    <div key={idx} className="flex gap-2 border-b border-slate-200/50 pb-1 last:border-0 last:pb-0">
                      <span className="text-slate-400 shrink-0">{log.substring(0, 10)}</span>
                      <span className={`${textColor} break-words min-w-0`}>{log.substring(11)}</span>
                    </div>
                  )
                })
              )}
              <div ref={logsEndRef} className="shrink-0" />
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}
