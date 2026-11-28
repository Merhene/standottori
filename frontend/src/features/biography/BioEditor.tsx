import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Placeholder from '@tiptap/extension-placeholder';
import { normalizeBioHtml } from './bioContent';
import './BioEditor.css';

interface BioEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  id?: string;
}

interface ToolbarButtonProps {
  label: string;
  icon?: string;
  text?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function ToolbarButton({ label, icon, text, active, disabled, onClick }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={
        'bio-editor__btn' +
        (active ? ' is-active' : '') +
        (disabled ? ' is-disabled' : '')
      }
    >
      {text ? <span className="bio-editor__btn-text">{text}</span> : <i className={`pi ${icon}`} aria-hidden />}
    </button>
  );
}

export default function BioEditor({ value, onChange, placeholder, id }: BioEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        strike: false,
      }),
      Underline,
      Placeholder.configure({
        placeholder: placeholder ?? 'Écrivez la biographie ici…',
      }),
    ],
    content: normalizeBioHtml(value),
    editorProps: {
      attributes: {
        class: 'bio-editor__prose',
        ...(id ? { id } : {}),
      },
    },
    onUpdate: ({ editor: current }) => {
      onChange(current.getHTML());
    },
  });

  if (!editor) return null;

  return (
    <div className="bio-editor">
      <div className="bio-editor__toolbar" role="toolbar" aria-label="Mise en forme">
        <ToolbarButton
          label="Gras"
          text="B"
          active={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
        />
        <ToolbarButton
          label="Italique"
          text="I"
          active={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        />
        <ToolbarButton
          label="Souligné"
          text="U"
          active={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        />
        <span className="bio-editor__sep" aria-hidden />
        <ToolbarButton
          label="Texte normal"
          text="P"
          active={editor.isActive('paragraph')}
          onClick={() => editor.chain().focus().setParagraph().run()}
        />
        <ToolbarButton
          label="Titre moyen"
          text="T"
          active={editor.isActive('heading', { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        />
        <ToolbarButton
          label="Grand titre"
          text="T+"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        />
        <span className="bio-editor__sep" aria-hidden />
        <ToolbarButton
          label="Liste à puces"
          icon="pi-list"
          active={editor.isActive('bulletList')}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        />
      </div>
      <EditorContent editor={editor} className="bio-editor__surface" />
      <p className="bio-editor__hint">
        Séparez les blocs avec Entrée. Gras / italique / titres pour personnaliser la mise en page.
        Chaque bloc est réparti autour des images sur le site.
      </p>
    </div>
  );
}
