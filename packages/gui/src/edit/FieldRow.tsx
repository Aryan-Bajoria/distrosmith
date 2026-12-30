import { getPath } from '@distrosmith/core';
import type { Context, Field, Issue, Recommendation } from '@distrosmith/engine';
import { memo, useEffect, useId, useRef, type ReactNode } from 'react';
import { PackagesView } from '../controls/lists.tsx';
import { VIEWS } from '../controls/views.tsx';
import { getEditor, useEditor } from '../state/editor.ts';
import {
  Button,
  CheckList,
  ListInput,
  MapInput,
  NumberInput,
  Picker,
  RadioList,
  Segmented,
  TextArea,
  TextInput,
  Toggle,
} from '../ui/controls.tsx';

const SEGMENTS = 5;
const LONG_LIST = 5;

function Control({
  field,
  value,
  context,
  labelledBy,
}: {
  field: Field;
  value: unknown;
  context: Context;
  labelledBy: string;
}) {
  const { control, path, label } = field;
  const onChange = (next: unknown) => getEditor().change([[path, next]], label);
  const shared = { label, onChange };
  switch (control.type) {
    case 'toggle':
      return <Toggle value={value as boolean} onChange={onChange} labelledBy={labelledBy} />;
    case 'number':
      return <NumberInput {...shared} {...control} value={value as number} />;
    case 'text':
      return control.multiline ? (
        <TextArea {...shared} mono={control.mono} placeholder={control.placeholder} value={value as string} />
      ) : (
        <TextInput
          value={value as string}
          onChange={onChange}
          mono={control.mono}
          placeholder={control.placeholder}
          aria-labelledby={labelledBy}
        />
      );
    case 'list':
      return path === 'software.packages' ? (
        <PackagesView {...shared} path={path} value={value as string[]} />
      ) : (
        <ListInput {...shared} placeholder={control.placeholder} value={value as string[]} />
      );
    case 'map':
      return <MapInput {...shared} {...control} value={value as Record<string, string>} />;
    case 'multi':
      return <CheckList {...shared} value={value as string[]} options={control.options(context)} />;
    case 'choice': {
      const options = control.options(context);
      const plain = !options.some(({ summary }) => summary);
      if (options.length >= (plain ? SEGMENTS + 1 : LONG_LIST))
        return <Picker {...shared} value={value as string} options={options} />;
      if (!plain) return <RadioList {...shared} value={value as string} options={options} />;
      return <Segmented {...shared} value={value as string} options={options} />;
    }
    case 'custom': {
      const View = VIEWS[control.view]!;
      return <View {...shared} path={path} value={value} />;
    }
  }
}

const WORDS = { error: 'Must be fixed', warning: 'Check this', advice: 'Good to know' };

export const IssueNote = ({ issue, children }: { issue: Issue; children?: ReactNode }) => (
  <div className={`issue ${issue.severity}`}>
    <p>
      <b>{issue.title}.</b> {issue.detail}
      <span className="hidden"> {WORDS[issue.severity]}</span>
    </p>
    <span className="row">
      {issue.fix && (
        <Button
          small
          kind={issue.severity === 'error' ? 'primary' : 'plain'}
          onClick={() => getEditor().change(issue.fix!.changes, issue.fix!.label)}
        >
          {issue.fix.label}
        </Button>
      )}
      {children}
    </span>
  </div>
);

interface RowProps {
  field: Field;
  context: Context;
  issues: Issue[];
  recommendations: Recommendation[];
}

export const FieldRow = memo(
  ({ field, context, issues, recommendations }: RowProps) => {
    const id = useId();
    const row = useRef<HTMLDivElement>(null);
    const focused = useEditor((state) => state.focus === field.path);
    useEffect(() => {
      if (!focused) return;
      row.current?.scrollIntoView({ block: 'center' });
      (
        row.current?.querySelector<HTMLElement>(
          '.field-control :is(input:checked, [aria-checked], input, button, textarea, select)',
        ) ?? row.current
      )?.focus({ preventScroll: true });
    }, [focused]);
    const wide = !['toggle', 'number'].includes(field.control.type);
    return (
      <div
        ref={row}
        className={`field ${wide ? 'wide' : ''}`}
        data-focused={focused || undefined}
        data-path={field.path}
      >
        <div className="field-name">
          <span id={id}>{field.label}</span>
          {field.help && <small>{field.help}</small>}
        </div>
        <div className="field-control">
          <Control
            field={field}
            value={getPath(context.config, field.path)}
            context={context}
            labelledBy={id}
          />
        </div>
        {issues.map((issue) => (
          <IssueNote key={issue.id} issue={issue} />
        ))}
        {recommendations.map(({ id: key, title, why, changes }) => (
          <div key={key} className="issue suggestion">
            <p>
              <b>{title}?</b> {why}
            </p>
            <span className="row">
              <Button small onClick={() => getEditor().change(changes, title)}>
                Yes
              </Button>
              <Button small kind="quiet" onClick={() => getEditor().dismiss(key)}>
                No, thanks
              </Button>
            </span>
          </div>
        ))}
      </div>
    );
  },
  (before, after) => before.context === after.context && before.field === after.field,
);
