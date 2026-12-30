import type { BuildPlan } from '@distrosmith/core';
import { useEffect, useState } from 'react';
import { useDerived } from '../state/derived.ts';

const PLAN_DELAY = 200;

/** Every stage of the next build with the exact commands and files it uses. */
export function Upcoming() {
  const { config, resolution } = useDerived();
  const [plan, setPlan] = useState<BuildPlan>();
  useEffect(() => {
    let current = true;
    const timer = setTimeout(
      () =>
        void import('@distrosmith/distros').then(({ createPlan }) => {
          if (current) setPlan(createPlan(config, resolution));
        }),
      PLAN_DELAY,
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [config, resolution]);
  if (!plan) return null;
  return (
    <section className="upcoming">
      <h3>What will run</h3>
      <p className="note">Open a stage to read its commands. Add your own under Files and scripts.</p>
      {plan.stages.map((stage) => (
        <details key={stage.id}>
          <summary>
            <span>{stage.title}</span>
            {stage.network && <small>Downloads</small>}
          </summary>
          {stage.script && (
            <pre className="log" tabIndex={0} aria-label={`Commands of ${stage.title}`}>
              {stage.script}
            </pre>
          )}
          {stage.files.length > 0 && (
            <>
              <h4>Files it writes</h4>
              <ul className="paths">
                {stage.files.map(({ path }) => (
                  <li key={path}>{path}</li>
                ))}
              </ul>
            </>
          )}
        </details>
      ))}
    </section>
  );
}
