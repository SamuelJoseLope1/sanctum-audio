
import { useEffect, useState } from 'react';



interface Props {

  storageKey?: string;

  value: string;

  onChange: (deviceId: string) => void;

  label?: string;

}



export default function OutputSelector({ storageKey = 'audioOut_stream', value, onChange, label = 'Salida' }: Props) {

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);



  useEffect(() => {

    const load = async () => {

      if (!navigator.mediaDevices?.enumerateDevices) return;

      try {

        const list = await navigator.mediaDevices.enumerateDevices();

        setDevices(list.filter((d) => d.kind === 'audiooutput'));

      } catch {}

    };

    load();

    navigator.mediaDevices?.addEventListener?.('devicechange', load);

    return () => navigator.mediaDevices?.removeEventListener?.('devicechange', load);

  }, []);



  return (

    <div className="out-sel">

      <span>{label}</span>

      <select

        value={value}

        onChange={(e) => {

          const next = e.target.value;

          try { localStorage.setItem(storageKey, next); } catch {}

          onChange(next);

        }}

      >

        <option value="default">Salida predeterminada</option>

        {devices.map((d, i) => (

          <option key={d.deviceId || i} value={d.deviceId}>

            {d.label || `Audio Out ${i + 1}`}

          </option>

        ))}

      </select>

    </div>

  );

}
