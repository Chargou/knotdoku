import exampleText from '../../levels/example-5.kdoku?raw';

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
];
