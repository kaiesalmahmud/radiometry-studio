/** The Studio's tools, in the order they are listed. */
export interface ToolInfo {
  id: string;
  name: string;
  group: number;
  /** The question the tool answers. */
  question: string;
  tryThis: string;
  /** The field trip that introduces the idea. */
  trip: string;
  level?: 'Intermediate' | 'Advanced';
}

export const TOOL_GROUPS = [
  ['Calibrate', 'Take readings with a radiometer and turn counts into kelvin.'],
  ['Build', 'Choose the parts of an instrument and see what each one costs you.'],
  ['Observe', 'Point the instrument at ground, sea and spectrum.'],
  ['Analyze', 'Work with recordings, your own or the examples.'],
  ['Practise', 'The equations behind everything, with numbers to check yourself on.'],
] as const;

export const tools: ToolInfo[] = [
  { id: 'bench', name: 'Virtual radiometer', group: 0, trip: 'calibrate-in-the-field', question: 'Can you calibrate a radiometer you have never seen, and spot what is wrong with it?', tryThis: 'Read the warm absorber, the cold absorber, the sky and then the field. Does the sky come out near 4.9 K? If not, something needs attention before you trust the field.' },
  { id: 'fourstate', name: 'Four-state calibration', group: 0, level: 'Advanced', trip: 'dicke-switching', question: 'Does a calibration still hold on data it has never seen?', tryThis: 'Compare the frozen and live calibration on the held-out cycles. Then add a 0.05 dB error to the Input 2 loss and see which one notices.' },
  { id: 'receiver', name: 'Receiver designer', group: 1, trip: 'parts-of-a-radiometer', question: 'Which part of the receiver sets its noise?', tryThis: 'Move the filter ahead of the amplifier. Which changes more, the total gain or the receiver noise?' },
  { id: 'antenna', name: 'Antenna pattern', group: 1, trip: 'earth-from-orbit', question: 'Where does the antenna really listen?', tryThis: 'Raise the element spacing above half a wavelength while the beam is steered. Look for a second full-strength lobe.' },
  { id: 'scene', name: 'Land scene', group: 2, trip: 'through-the-canopy', question: 'Which layer does the signal come from?', tryThis: 'Set the angle to zero and compare the two polarizations. Then raise the angle until they part.' },
  { id: 'orbit', name: 'Earth from orbit', group: 2, trip: 'earth-from-orbit', question: 'What does one pixel from space contain?', tryThis: 'Move along the orbit until the footprint crosses a coast. Does the reading jump, or does it slide?' },
  { id: 'signal', name: 'Signal and spectrum', group: 2, level: 'Intermediate', trip: 'microwave-signals', question: 'What is inside the band the receiver averages?', tryThis: 'Find the tone in the average spectrum, then find it in the waterfall. Is it always on?' },
  { id: 'rfi', name: 'Interference lab', group: 2, level: 'Intermediate', trip: 'spectrum-sharing', question: 'Which rule removes interference without throwing away good data?', tryThis: 'Cut hot cells, then cut hot channels. Which one leaves less error, and which keeps more data?' },
  { id: 'flight', name: 'Survey simulator', group: 2, level: 'Intermediate', trip: 'earth-from-orbit', question: 'What happens to a survey near water and near a transmitter?', tryThis: 'Fly higher and watch the shoreline blur. Then switch to the ground route and stretch the time between calibrations.' },
  { id: 'recording', name: 'Field recording', group: 3, trip: 'stability', question: 'Which samples in this recording can you trust?', tryThis: 'Find the raised stretch in the timeline, then look for it on the map. Turn on screening and compare the two averages.' },
  { id: 'retrieval', name: 'Soil moisture retrieval', group: 3, level: 'Advanced', trip: 'soil-moisture', question: 'Does one pair of readings pin down one moisture value?', tryThis: 'Look at the width of the good-fit region. Then fix the canopy opacity and see how much it shrinks.' },
  { id: 'compare', name: 'Method comparison', group: 3, level: 'Advanced', trip: 'soil-moisture', question: 'Is the new method really better, or just lucky?', tryThis: 'Switch from resampling rows to resampling whole groups. Does the interval still stay clear of zero?' },
  { id: 'equations', name: 'Equations and practice', group: 4, trip: 'radiometer-equation', question: 'How does the answer change when one number changes?', tryThis: 'Change which input the curve sweeps, then pin a result and compare it with a new one.' },
];
