import exampleText from '../../levels/example-5.kdoku?raw';
import meow1 from '../../levels/meow1.kdoku?raw';
import meow4 from '../../levels/meow4.kdoku?raw';
import meow5 from '../../levels/meow5.kdoku?raw';
import meow6 from '../../levels/meow6.kdoku?raw';
import meow7correct from '../../levels/meow7correct.kdoku?raw';
import meow224 from '../../levels/meow224.kdoku?raw';
import meow225 from '../../levels/meow225.kdoku?raw';
import meow226 from '../../levels/meow226.kdoku?raw';
import meowg1 from '../../levels/meowg1.kdoku?raw';
import meow231 from '../../levels/meow231.kdoku?raw';
import meowg2 from '../../levels/meowg2.kdoku?raw';

export interface BundledLevel {
  readonly id: string;
  readonly name: string;
  readonly text: string;
}

export const bundledLevels: readonly BundledLevel[] = [
  {
    id: 'knot-example-5',
    name: 'Example 5×5',
    text: exampleText,
  },
  {
    id: 'meow224',
    name: 'Meow 224 · 9×9',
    text: meow224,
  },
  {
    id: 'meow1',
    name: 'Meow 1 · 10×10',
    text: meow1,
  },
  {
    id: 'meow4',
    name: 'Meow 4 · 10×10',
    text: meow4,
  },
  {
    id: 'meow5',
    name: 'Meow 5 · 10×10',
    text: meow5,
  },
  {
    id: 'meow6',
    name: 'Meow 6 · 10×10',
    text: meow6,
  },
  {
    id: 'meow226',
    name: 'Meow 226 · 10×10',
    text: meow226,
  },
  {
    id: 'meowg1',
    name: 'Meow g1 · 10×10',
    text: meowg1,
  },
  {
    id: 'meow7correct',
    name: 'Meow 7 · 11×11 (corrected)',
    text: meow7correct,
  },
  {
    id: 'meow225',
    name: 'Meow 225 · 11×11',
    text: meow225,
  },
  {
    id: 'meow231',
    name: 'Meow 231 · HARD',
    text: meow231,
  },
  {
    id: 'meowg2',
    name: 'Meow g2 · HARD',
    text: meowg2,
  },
];
