import * as monaco from 'monaco-editor';
import React from 'react';

import defineTheme from '../DefinitionCode/theme';

type Props = {
  containerId: string;
  value?: string;
  readOnly?: boolean;
  language: string;
  fileUrl?: string;
  runtime?: any;
  id?: string;
  onChange?: (params: any) => void;
  onBlurEditor?: (value: string) => void;
  theme?: 'default' | 'hc-black';
};

class DefinitionCode extends React.Component<Props> {
  editor?: monaco.editor.IStandaloneCodeEditor;
  resizeObserver?: ResizeObserver;
  layoutRafId?: number;

  componentDidMount() {
    const {
      containerId,
      value = '',
      language,
      readOnly,
      onChange,
      onBlurEditor,
      fileUrl = `//b.txt`,
      theme = 'default',
    } = this.props;
    const container: any = document.getElementById(containerId);
    if (container) {
      container.innerHTML = '';
    }
    if (defineTheme) {
      monaco.editor.defineTheme('default', defineTheme as any);
      monaco.editor.setTheme('default');
    }
    const modelUri = monaco.Uri.parse(`${containerId}:${fileUrl}`);
    let model = monaco.editor.getModel(modelUri);
    if (!model) {
      model = monaco.editor.createModel(value, language, modelUri);
      model.setValue(value);
    } else if (model.getValue() !== value) {
      model.setValue(value);
    }
    this.editor = monaco.editor.create(container, {
      value,
      language,
      readOnly,
      minimap: { enabled: false },
      automaticLayout: true,
      model,
      theme: theme,
    });
    // Re-layout on the next frame and whenever the host container resizes (e.g. modal open animation).
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      this.layoutRafId = window.requestAnimationFrame(() => {
        this.editor?.layout();
      });
    }
    if (container && typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.editor?.layout();
      });
      this.resizeObserver.observe(container);
    }
    // Monaco keeps one theme for the page, which expression editors set light;
    // a code editor takes its own back when focused.
    this.editor.onDidFocusEditorText(() => monaco.editor.setTheme(theme));
    const textModel: monaco.editor.ITextModel | null = this.editor.getModel();
    if (textModel) {
      if (onChange) {
        this.editor.onDidChangeModelContent(() => onChange(textModel.getValue()));
      }
      if (onBlurEditor) {
        this.editor.onDidBlurEditorText(() => {
          onBlurEditor(textModel.getValue());
        });
      }

      monaco.editor.setModelLanguage(textModel, language);
    }
  }

  componentWillReceiveProps(nextProps: Props) {
    const { language, value, runtime } = nextProps;
    if (language !== this.props.language || runtime !== this.props.runtime || value !== this.props.value) {
      const model = this.editor?.getModel();
      const nextVal = value || '';
      if (model && model.getValue() !== nextVal) {
        model.setValue(nextVal);
      }
    }
  }
  componentWillUnmount() {
    if (this.layoutRafId !== undefined && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.layoutRafId);
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
    }
    if (this.editor) {
      this.editor.dispose();
    }
  }
  shouldComponentUpdate() {
    return false;
  }

  render() {
    return null;
  }
}

export default DefinitionCode;
