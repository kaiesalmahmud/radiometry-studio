import { range } from '../physics/core';

/** The farm of the first trip: a tripod radiometer above a dry and a wet field. */
export function Farm({ dry, transmitter }: { dry: number; transmitter: boolean }) {
  const aim = 500 - 3 * dry;
  const tilt = (Math.atan2(350 - aim, 218) * 180) / Math.PI;
  const alt = `A tripod radiometer receives microwaves from ${dry === 100 ? 'the dry field' : dry === 0 ? 'the wet field' : 'both fields'}. ${transmitter ? 'A transmitter also contributes energy.' : ''}`;
  return (
    <svg class="farm" viewBox="0 0 700 470" role="img" aria-label={alt}>
      <defs>
        <linearGradient id="farm-air" x2="0" y2="1"><stop stop-color="#87c8d5" /><stop offset="1" stop-color="#fff3cf" /></linearGradient>
        <linearGradient id="farm-dirt" x2=".3" y2="1"><stop stop-color="#e6ab58" /><stop offset="1" stop-color="#a0532d" /></linearGradient>
        <linearGradient id="farm-pool" x2="0" y2="1"><stop stop-color="#719d85" /><stop offset="1" stop-color="#245859" /></linearGradient>
        <linearGradient id="farm-alloy"><stop stop-color="#819aab" /><stop offset=".42" stop-color="#f5fcff" /><stop offset="1" stop-color="#7497a2" /></linearGradient>
        <pattern id="farm-speck" width="73" height="39" patternUnits="userSpaceOnUse"><path d="M4 10h5m26 11h13m14 12h7" stroke="#fff3c7" stroke-width="2" opacity=".25" /></pattern>
      </defs>
      <path fill="url(#farm-air)" d="M0 0H700V280H0Z" />
      <circle cx="560" cy="88" r="58" fill="#fff7d8" opacity=".22" /><circle cx="560" cy="88" r="41" fill="#ffefbb" />
      <path d="M0 158Q55 144 111 174T235 172T362 180Q408 165 501 169T700 130V275H0" fill="#83aead" />
      <path d="M0 173Q100 217 200 192T393 205T557 188T700 175V269H0" fill="#527f77" />
      <path fill="#345e56" d="M0 233Q121 200 249 229T509 220T700 210V263H0" />
      {[18, 43, 67, 170, 185, 217, 474, 495, 579, 604, 622, 690].map((v, j) => (
        <path key={v} fill="#244f49" d={`M${v - 9} 239q-2 -${56 + (j % 3) * 17} 10 -${58 + (j % 3) * 17}q9 2 8 ${58 + (j % 3) * 17}Z`} />
      ))}
      <path fill="#fff2d9" d="M92 231v-29l20-16 20 16v29Z" /><path fill="#c5cebb" d="M132 202h24v29h-24Z" />
      <path fill="#a05539" d="M86 205l26-22h26l24 22h-31l-19-16-20 16Z" /><path fill="#344e4d" d="M105 231v-19h13v19Z" />
      <path fill="url(#farm-dirt)" d="M0 232H350V470H0Z" /><path fill="url(#farm-pool)" d="M350 232H700V470H350Z" />
      {range(31, (j) => (
        <path key={j} d={`M${50 + j * 20} 232L${350 + (j - 15) * 54} 476l13 0Z`} fill={j < 15 ? '#70381e' : '#092f38'} opacity=".22" />
      ))}
      <path fill="url(#farm-speck)" d="M0 232H700V470H0Z" /><path d="M350 232V470" stroke="#e1ce99" stroke-width="6" />
      <g fill="#9fdbcd" opacity=".5"><ellipse cx="458" cy="307" rx="51" ry="5" /><ellipse cx="599" cy="330" rx="56" ry="6" /><ellipse cx="553" cy="342" rx="37" ry="4" /><ellipse cx="627" cy="399" rx="68" ry="8" /></g>
      <path d={`M350 148L${aim - 98} 366Q${aim} 415 ${aim + 98} 366Z`} fill="#fff7bc" opacity=".2" />
      {[dry, 100 - dry].map((share, j) => share > 0 && (
        <g key={j}>
          <ellipse cx={200 + j * 300} cy="366" rx={45 + share * 0.55} ry={14 + share * 0.13} stroke="#fff7be" stroke-dasharray="7 5" stroke-width="2.5" fill="#ffffad" fill-opacity={0.1 + share * 0.002} />
          {[-32, 0, 32].map((t) => (
            <path key={t} class="flow" d={`M${200 + j * 300 + t} 366L350 148`} stroke="#fffdd2" stroke-width={1 + share * 0.024} fill="none" stroke-linecap="round" stroke-dasharray="9 20" />
          ))}
        </g>
      ))}
      <ellipse cx="355" cy="342" rx="86" ry="12" fill="#152a29" opacity=".25" />
      <path d="M350 168V312M350 182L291 343M350 182L410 343" stroke="#17313b" stroke-width="12" fill="none" stroke-linecap="round" />
      <path d="M350 177V262M348 190L311 292M352 190L390 292" stroke="url(#farm-alloy)" stroke-width="7" fill="none" />
      <g transform={`rotate(${tilt} 350 148)`}>
        <rect x="316" y="79" width="68" height="89" rx="10" fill="#14313e" /><rect x="319" y="74" width="62" height="71" rx="8" fill="#f6f4e6" />
        <path d="M327 87h46m-46 8h46m-46 8h46" stroke="#92a8ab" stroke-width="3" /><rect x="331" y="151" width="38" height="36" fill="#cc8839" />
        <path d="M329 181h42l40 64H289Z" fill="url(#farm-alloy)" stroke="#1d3540" stroke-width="3" /><rect x="286" y="239" width="128" height="13" rx="6" fill="#152e3b" />
        <circle cx="350" cy="148" r="17" fill="#264550" /><circle cx="350" cy="148" r="8" fill="#9ab6c0" />
      </g>
      <g font-size="24" font-weight="600" text-anchor="middle" fill="white">
        {['Dry soil', 'Wet soil'].map((t, i) => (
          <g key={t}><rect x={[168, 532][i] - 77} y="412" width="154" height="42" rx="21" fill="#132c32" opacity=".88" /><text x={[168, 532][i]} y="441">{t}</text></g>
        ))}
      </g>
      <g fill="#103847" font-size="24" font-weight="650"><text x="28" y="43">Microwave radiometer</text><path d={`M28 56H262L${350 + 45 * Math.sin((tilt * Math.PI) / 180)} 100`} stroke="#264b54" fill="none" stroke-width="1.6" /></g>
      {transmitter && (
        <>
          <path d="M647 248V125L625 248M647 125L669 248" fill="none" stroke="#773c28" stroke-width="6" /><circle cx="647" cy="125" r="8" fill="#fa642c" />
          <path d="M635 125L396 226" stroke="#ff6d32" stroke-width="5" class="flow" stroke-dasharray="12 17" />
        </>
      )}
    </svg>
  );
}
