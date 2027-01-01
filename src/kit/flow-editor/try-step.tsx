// "Try this step" in the inspector: run one step of the draft with sample data, and keep what it
// answered so that the next step can use it.
import { useId, useState, type ReactElement } from 'react';
import { Button, Field, Textarea } from '../components.js';
import { DataTree } from './data-tree.js';
import { feLabel, localized } from './labels.js';
import type { StepTestResult, StepTester } from './types.js';

export interface StepTests {
  readonly sample: string;
  readonly setSample: (text: string) => void;
  readonly results: Readonly<Record<string, StepTestResult>>;
  readonly running: string | null;
  readonly problem: string | null;
  readonly run: (nodeId: string) => void;
}

/** The state of the tries of one editor; `null` without a tester. */
export function useStepTests(tester: StepTester | undefined): StepTests | null {
  const [sample, setSample] = useState('{}');
  const [results, setResults] = useState<Readonly<Record<string, StepTestResult>>>({});
  const [running, setRunning] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (tester === undefined) return null;
  const run = (nodeId: string): void => {
    let payload: unknown;
    try {
      payload = JSON.parse(sample.trim() === '' ? '{}' : sample);
    } catch {
      setProblem(feLabel('tryBadJson'));
      return;
    }
    setProblem(null);
    setRunning(nodeId);
    const steps = Object.fromEntries(
      Object.entries(results)
        .filter(([, result]) => result.state === 'succeeded')
        .map(([id, result]) => [id, result.outputs]),
    );
    tester({ node_id: nodeId, payload, steps }).then(
      (result) => {
        setResults((was) => ({ ...was, [nodeId]: result }));
        setRunning(null);
      },
      (error: unknown) => {
        setProblem(error instanceof Error ? error.message : feLabel('tryUnreachable'));
        setRunning(null);
      },
    );
  };
  return { sample, setSample, results, running, problem, run };
}

export function TryStep({
  nodeId,
  tests,
}: {
  readonly nodeId: string;
  readonly tests: StepTests;
}): ReactElement {
  const id = useId();
  const result = tests.results[nodeId];
  const busy = tests.running === nodeId;
  const failed = result !== undefined && result.ran && result.state !== 'succeeded';
  return (
    <>
      <Field label={feLabel('trySample')} htmlFor={id} error={tests.problem ?? undefined}>
        <Textarea
          id={id}
          className="ok-fe-mono"
          rows={3}
          spellCheck={false}
          value={tests.sample}
          onChange={(event) => tests.setSample(event.target.value)}
        />
      </Field>
      <Button size="sm" icon="play" disabled={tests.running !== null} onClick={() => tests.run(nodeId)}>
        {busy ? feLabel('tryRunning') : feLabel('tryRun')}
      </Button>
      <div aria-live="polite">
        {result === undefined || busy ? null : (
          <div className="ok-fe-try" data-state={failed ? 'failed' : result.ran ? 'ok' : 'held'}>
            <p className="ok-fe-try__head">
              {!result.ran
                ? feLabel(result.would_send === undefined ? 'tryWouldCall' : 'tryWouldSend')
                : feLabel(failed ? 'tryFailed' : 'tryOk')}
            </p>
            {failed ? (
              <p className="ok-fe-try__why">
                {localized(result.explanation, result.reason_code ?? '')}
                {result.error_detail ? <span>{result.error_detail}</span> : null}
              </p>
            ) : (
              <DataTree
                label={feLabel('stepOutputs')}
                node={result.ran ? nodeId : undefined}
                value={result.ran ? result.outputs : (result.would_send ?? result.would_call)}
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}
