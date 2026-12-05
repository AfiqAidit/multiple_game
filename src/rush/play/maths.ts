import { h } from '../../party/dom';
import { streak } from './streak';
import type { Sum } from '../games/maths';
import { pause, type Start } from './types';

export const startMaths: Start<Sum[]> = (root, questions, done) => {
  const chosen: number[] = [];
  let stopped = false;
  let locked = false;
  const run = streak();

  function draw(): void {
    const question = questions[chosen.length];
    const buttons = question.options.map((option, i) =>
      h(
        'button',
        {
          class: 'choice',
          type: 'button',
          onpointerdown: (event: PointerEvent) => {
            event.preventDefault();
            if (locked || stopped) return;
            locked = true;
            chosen.push(i);
            run.answer(i === question.answer, event);
            buttons[i].classList.add(i === question.answer ? 'right' : 'wrong');
            if (i !== question.answer) buttons[question.answer].classList.add('right');
            void pause(260).then(() => {
              if (stopped) return;
              locked = false;
              if (chosen.length >= questions.length) return done();
              draw();
            });
          },
        },
        String(option),
      ),
    );
    root.replaceChildren(h('div', { class: 'sum' }, question.text), run.label, h('div', { class: 'choices' }, ...buttons));
  }

  draw();
  return {
    stop: () => void (stopped = true),
    input: () => [...chosen],
  };
};
