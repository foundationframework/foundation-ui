# Flow editor (`@ottili/foundation-ui/kit/flow-editor`)

The node editor of Ottili Flows for every product. It is presentational and controlled: the spec
comes in as a prop, every change goes out through `onChange`, and it never fetches. The spec is a
FlowSpec v1 (or anything with `nodes`, `edges` and `trigger.node_id`); members the editor does not
know are kept.

```tsx
import { FlowEditor, problemsOf } from '@ottili/foundation-ui/kit/flow-editor';
import '@ottili/foundation-ui/kit.css';
import '@ottili/foundation-ui/kit-flow-editor.css';

const [spec, setSpec] = useState(loaded);
const publishable = problemsOf(spec, manifests, findings).length === 0;

<FlowEditor
  spec={spec}
  onChange={setSpec}
  nodeTypes={manifests} // GET registry/nodes (node-manifest-v1)
  findings={findings} // GET validate; node_id or node_key puts them on the node
  actions={<Button disabled={!publishable}>Publish</Button>}
/>;
```

## Components

| Component       | Use                                        | Main props                                                                                                                                                                  |
| --------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `FlowEditor`    | The whole editor                           | `spec`, `onChange`, `nodeTypes`, `findings`, `mode` (`edit`, `view`, `run`), `stepStates`, `actions`, `height`, `historyKey`, `summarize`                                   |
| `FlowCanvas`    | Only the drawing surface (no undo history) | `spec`, `nodeTypes`, `onChange(next, { coalesce })`, `readOnly`, `selection`, `onSelectionChange`, `problems`, `stepStates`, `onOpenNode`; a `ref` gives `FlowCanvasHandle` |
| `FlowPalette`   | The node list                              | `nodeTypes`, `onAdd`, `onDrag`, `onDrop`                                                                                                                                    |
| `FlowInspector` | Settings of the selection                  | `spec`, `nodeTypes`, `selection`, `problems`, `onChange`, `readOnly`                                                                                                        |

Without React: `connect`, `canConnect`, `addNode`, `removeNodes`, `duplicateNodes`, `insertOnEdge`,
`validateFlow`, `mergeProblems`, `autoLayout`, `fitView`, `record`/`undo`/`redo`, `fieldsOf`.

## Rules worth knowing

- Refused: a node to itself, into the trigger, out of an end, twice the same, a cycle, a second edge
  from a named outcome.
- A `condition` or `branch` without declared outcomes shows **If** and **Else**. They write no
  `from.port`: "If" adds an edge with a `condition` (empty until filled in, and reported), "Else" is
  the one edge without.
- `on_error` is drawn as a dashed red line and set in the inspector.
- Form fields come from `input_schema`; `format: "textarea" | "expression"`, `x-ottili-title`,
  `x-ottili-description` and `x-ottili-enum` (`{ en, de }`) refine them.

## Mouse, keyboard, touch

| Do                    | Mouse                                                                  | Keyboard                                         | Touch                         |
| --------------------- | ---------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------- |
| Pan, zoom             | drag background, Space+drag, wheel; Ctrl/⌘+wheel                       | `+` `-` `0`                                      | one finger; pinch             |
| Select                | click, Shift+click, Shift+drag a rectangle                             | Tab, Shift+Enter, Ctrl/⌘+A                       | tap                           |
| Move                  | drag (Alt: no grid)                                                    | arrows (Shift: larger steps)                     | drag                          |
| Connect               | drag port to port; drop on empty space to add                          | `C` or the port button, then Enter on the target | tap the port, then the target |
| Add                   | palette drag or click, `+` beside a port, `+` on an edge, double click | Enter on a palette entry                         | the "Add" sheet               |
| Remove                | edge toolbar, node menu                                                | Delete                                           | selection bar                 |
| Undo, redo, duplicate | tool bar, node menu                                                    | Ctrl/⌘+Z, Shift+Z, D                             | tool bar                      |
