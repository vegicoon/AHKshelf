// Sets up the Monaco code editor to run fully offline (no CDN),
// and registers AutoHotkey syntax colors.
// "editor/editor.api" = the editor only, without Monaco's 80+ built-in languages (much smaller).
import * as monaco from 'monaco-editor/editor/editor.api'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import { loader } from '@monaco-editor/react'
import { registerAhkLanguage } from './ahkLanguage'
// Monaco's icon font (diff +/- marks, folding arrows). The package doesn't export this file, so use its path.
import '../../../../node_modules/monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css'

self.MonacoEnvironment = {
  getWorker: () => new EditorWorker()
}

loader.config({ monaco })
registerAhkLanguage(monaco)
