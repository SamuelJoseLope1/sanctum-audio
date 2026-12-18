import React, { useEffect, useState } from 'react';

import { Speaker, RefreshCw } from 'lucide-react';

import { AudioSinkDevice, listAudioOutputDevices } from './audioOutputRouter';



interface AudioOutputSelectorProps {

  storageKey: string;

  value: string;

  onChange: (deviceId: string) => void;

  label?: string;

}



export const AudioOutputSelector: React.FC<AudioOutputSelectorProps> = ({

  storageKey,

  value,

  onChange,

  label = 'Salida de Audio'

}) => {

  const [devices, setDevices] = useState<AudioSinkDevice[]>([

    { deviceId: 'default', label: 'Salida predeterminada del sistema' }

  ]);

  const [loading, setLoading] = useState(false);



  async function refreshDevices() {

    setLoading(true);

    const list = await listAudioOutputDevices();

    setDevices(list);

    setLoading(false);

  }



  useEffect(() => {

    refreshDevices();

    const onDeviceChange = () => {

      refreshDevices();

    };

    if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {

      navigator.mediaDevices.addEventListener('devicechange', onDeviceChange);

    }

    return () => {

      if (navigator.mediaDevices && navigator.mediaDevices.removeEventListener) {

        navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange);

      }

    };

  }, []);



  return (

    <div className="flex items-center gap-1.5 bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs">

      <Speaker className="w-3.5 h-3.5 text-emerald-400 shrink-0" />

      <span className="text-zinc-400 shrink-0 hidden sm:inline">{label}:</span>

      <select

        value={value}

        onChange={(e) => {

          const nextId = e.target.value;

          try {

            localStorage.setItem(storageKey, nextId);

          } catch {}

          onChange(nextId);

        }}

        className="bg-transparent text-zinc-100 text-xs focus:outline-none max-w-[220px] truncate"

      >

        {devices.map((d) => (

          <option key={d.deviceId} value={d.deviceId} className="bg-zinc-900 text-white">

            {d.label}

          </option>

        ))}

      </select>

      <button

        type="button"

        onClick={refreshDevices}

        title="Actualizar salidas de audio"

        className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"

      >

        <RefreshCw className={'w-3 h-3 ' + (loading ? 'animate-spin' : '')} />

      </button>

    </div>

  );

};

