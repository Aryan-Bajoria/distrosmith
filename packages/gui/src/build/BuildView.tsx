import type { BuildState, StageState } from '@distrosmith/builder';
import type { TaskState } from '@distrosmith/server';
import { ArrowLeft, Check, CircleNotch, Pause, X } from '@phosphor-icons/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../state/api.ts';
import { useDerived } from '../state/derived.ts';
import { getEditor, useEditor } from '../state/editor.ts';
import { IssueNote } from '../edit/FieldRow.tsx';
import { Button, Problem, Toggle, useAction } from '../ui/controls.tsx';
import { ago, bytes, duration, megabytes } from '../ui/format.ts';
import { Finished } from './Finished.tsx';
import { Upcoming } from './Upcoming.tsx';

const LOG_LINES = 2000;
const ACTIVE = new Set(['running', 'paused']);

/** Follows one build as it reports. */
function useBuild(id?: string) {
  const [state, setState] = useState<BuildState>();
  const [task, setTask] = useState<TaskState>();
  const [log, setLog] = useState<string[]>([]);
  useEffect(() => {
    setState(undefined);
    setTask(undefined);
    setLog([]);
    if (!id) return;
    const events = api.builds.events(id);
    let waiting: string[] = [];
    const timer = setInterval(() => {
      if (waiting.length) {
        const lines = waiting;
        waiting = [];
        setLog((before) => [...before, ...lines].slice(-LOG_LINES));
      }
    }, 250);
    events.addEventListener('open', () => {
      waiting = [];
      setLog([]);
    });
    events.addEventListener('state', ({ data }) => setState(JSON.parse(data as string) as BuildState));
    events.addEventListener('task', ({ data }) => setTask(JSON.parse(data as string) as TaskState));
    events.addEventListener('log', ({ data }) => {
      const line = JSON.parse(data as string) as string;
      if (!line.startsWith('::')) waiting.push(line);
    });
    return () => {
      clearInterval(timer);
      events.close();
    };
  }, [id]);
  return { state, task, log };
}

const ICONS = {
  done: <Check weight="bold" aria-label="Done" />,
  cached: <Check weight="bold" aria-label="Kept from before" />,
  failed: <X weight="bold" aria-label="Failed" />,
  running: <CircleNotch className="turning" aria-label="Working" />,
  waiting: null,
};

const Stage = ({ stage, paused }: { stage: StageState; paused: boolean }) => (
  <li className={stage.status}>
    <span className="stage-icon">
      {paused && stage.status === 'running' ? (
        <Pause weight="fill" aria-label="Paused" />
      ) : (
        ICONS[stage.status]
      )}
    </span>
    <span className="stage-name">
      {stage.title}
      {stage.status === 'running' && stage.text && <small>{stage.text}</small>}
      {stage.notes.map((note) => (
        <small key={note}>{note}</small>
      ))}
    </span>
    <small>{stage.status === 'cached' ? 'Kept' : stage.seconds ? duration(stage.seconds) : ''}</small>
    {stage.status === 'running' && <progress value={stage.progress} max={1} aria-label={stage.title} />}
  </li>
);

function Log({ lines }: { lines: string[] }) {
  const box = useRef<HTMLPreElement>(null);
  const following = useRef(true);
  useEffect(() => {
    if (following.current && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines]);
  return (
    <pre
      ref={box}
      className="log"
      tabIndex={0}
      aria-label="Build log"
      onScroll={({ currentTarget: { scrollTop, scrollHeight, clientHeight } }) => {
        following.current = scrollHeight - scrollTop - clientHeight < 40;
      }}
    >
      {lines.join('\n')}
    </pre>
  );
}

const HEADINGS: Record<BuildState['status'], (state: BuildState) => string> = {
  running: ({ title }) => `Building ${title}`,
  paused: ({ title }) => `${title} is paused`,
  finished: ({ title }) => `${title} is ready`,
  failed: ({ title }) => `${title} stopped`,
  cancelled: ({ title }) => `${title} was cancelled`,
};

function Running({ id, onRestart }: { id: string; onRestart: () => void }) {
  const { state, task, log } = useBuild(id);
  const control = useAction((action: 'pause' | 'resume' | 'cancel' | 'retry') =>
    api.builds.control(id, action),
  );
  if (!state)
    return (
      <p className="note" role="status">
        Opening the build
      </p>
    );
  const { status, problem } = state;
  const paused = status === 'paused';
  return (
    <div className="build-body">
      <section className="build-main">
        <header>
          <h2 aria-live="polite">{HEADINGS[status](state)}</h2>
          <div className="row">
            {status === 'running' && <Button onClick={() => void control.run('pause')}>Pause</Button>}
            {paused && (
              <Button kind="primary" onClick={() => void control.run('resume')}>
                Continue
              </Button>
            )}
            {ACTIVE.has(status) && <Button onClick={() => void control.run('cancel')}>Cancel</Button>}
            {status === 'cancelled' && (
              <Button kind="primary" onClick={onRestart}>
                Continue where it stopped
              </Button>
            )}
          </div>
        </header>
        {ACTIVE.has(status) && (
          <>
            <progress className="overall" value={state.progress} max={1} aria-label="Whole build" />
            <p className="note">
              {Math.round(state.progress * 100)}%
              {state.remaining ? `, about ${duration(state.remaining)} left` : ''}
            </p>
          </>
        )}
        <Problem>{control.problem}</Problem>
        {problem && (
          <div className="issue error">
            <p>
              <b>{problem.title}.</b> {problem.advice}
            </p>
            <span className="row">
              {problem.path && (
                <Button small onClick={() => getEditor().reveal(problem.path!)}>
                  Go to the setting
                </Button>
              )}
              <Button
                small
                kind="primary"
                onClick={() => {
                  if (problem.retry) void control.run('retry').then(onRestart);
                  else onRestart();
                }}
              >
                Try again
              </Button>
            </span>
          </div>
        )}
        {status === 'finished' && <Finished state={state} task={task} />}
        <ol className="stages">
          {state.stages.map((stage) => (
            <Stage key={stage.id} stage={stage} paused={paused} />
          ))}
        </ol>
      </section>
      <section className="build-log" aria-label="Log">
        <h3>Log</h3>
        <Log lines={log} />
      </section>
    </div>
  );
}

function Before({ start }: { start: (fresh: boolean) => Promise<unknown> }) {
  const { config, resolution, issues } = useDerived();
  const online = useEditor((state) => state.online);
  const host = useEditor((state) => state.host);
  const [fresh, setFresh] = useState(false);
  const [copied, setCopied] = useState(false);
  const begin = useAction(start);
  const errors = issues.filter(({ severity }) => severity === 'error');
  const advice = issues.filter(({ severity }) => severity === 'advice');
  const needed = resolution.estimate.installed * 3.2 * 1e6;
  const short = host && host.freeDisk < needed;
  const command = `distrosmith build ${config.identity.id}.json`;
  return (
    <div className="before">
      <h2>
        {errors.length
          ? 'Fix these before building'
          : `Build ${config.identity.name} ${config.identity.version}`}
      </h2>
      {errors.map((issue) => (
        <IssueNote key={issue.id} issue={issue}>
          <Button small onClick={() => getEditor().reveal(issue.path)}>
            Show the option
          </Button>
        </IssueNote>
      ))}
      <p>
        The ISO will be about {megabytes(resolution.estimate.image)}. Building needs about {bytes(needed)} of
        free space{host ? `, and this computer has ${bytes(host.freeDisk)}` : ''}.
      </p>
      {short && <p className="issue warning">There may not be enough free space to finish.</p>}
      {advice.length > 0 && (
        <details>
          <summary>Good to know ({advice.length})</summary>
          {advice.map((issue) => (
            <IssueNote key={issue.id} issue={issue} />
          ))}
        </details>
      )}
      {online ? (
        <>
          <div className="line">
            <span>
              Look for newer packages<small>Leave off to reuse finished stages and downloads.</small>
            </span>
            <Toggle label="Look for newer packages" value={fresh} onChange={setFresh} />
          </div>
          <Problem>{begin.problem}</Problem>
          <Button
            kind="primary"
            disabled={errors.length > 0 || begin.busy}
            onClick={() => void begin.run(fresh)}
          >
            {begin.busy ? 'Preparing files' : 'Build the ISO'}
          </Button>
        </>
      ) : (
        <>
          <p>
            A web page cannot build an operating system. Install Distrosmith on a Linux computer, put this
            project in a file from the menu under its name, and run:
          </p>
          <div className="command-line">
            <code>{command}</code>
            <Button
              small
              onClick={() => void navigator.clipboard.writeText(command).then(() => setCopied(true))}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function BuildView() {
  const online = useEditor((state) => state.online);
  const [builds, setBuilds] = useState<BuildState[]>([]);
  const [chosen, setChosen] = useState<string>();
  const refresh = useCallback(async () => {
    const found = await api.builds.list();
    setBuilds(found);
    return found;
  }, []);
  useEffect(() => {
    if (online) void refresh().then((found) => setChosen(found.find(({ status }) => ACTIVE.has(status))?.id));
  }, [online, refresh]);
  const start = async (fresh: boolean) => {
    await getEditor().flush();
    const { id } = await api.builds.start(getEditor().config, fresh);
    await refresh();
    setChosen(id);
  };
  const remove = useAction(async (id: string) => {
    await api.builds.remove(id);
    await refresh();
  });
  return (
    <main className="build">
      <div className="row">
        <Button small kind="quiet" onClick={() => getEditor().update({ view: 'edit' })}>
          <ArrowLeft aria-hidden />
          Back to editing
        </Button>
        {chosen && (
          <Button
            small
            kind="quiet"
            onClick={() => {
              setChosen(undefined);
              void refresh();
            }}
          >
            All builds
          </Button>
        )}
      </div>
      {chosen ? (
        <Running key={chosen} id={chosen} onRestart={() => void start(false)} />
      ) : (
        <div className="build-body">
          <div className="build-main">
            <Before start={start} />
            {builds.length > 0 && (
              <section className="earlier">
                <h3>Earlier builds</h3>
                <Problem>{remove.problem}</Problem>
                <ul className="rows">
                  {builds.map((build) => (
                    <li key={build.id}>
                      <span>
                        <b>{build.title}</b>
                        <small>
                          {
                            {
                              finished: `${bytes(build.metrics.iso ?? 0)}, ready`,
                              failed: 'Stopped',
                              cancelled: 'Cancelled',
                              running: 'Building',
                              paused: 'Paused',
                            }[build.status]
                          }
                          . {ago(build.startedAt)}
                        </small>
                      </span>
                      <span className="row">
                        <Button small onClick={() => setChosen(build.id)}>
                          Open
                        </Button>
                        {!ACTIVE.has(build.status) && (
                          <Button small onClick={() => void remove.run(build.id)}>
                            Delete
                          </Button>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
          <Upcoming />
        </div>
      )}
    </main>
  );
}
