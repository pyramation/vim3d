{{
  const types = new Set(['NAME', 'CHANNEL', 'CAMERA', 'NEWNAME', 'PARAM',
    'FLOAT', 'INT', 'PATH', 'DIR', 'OUT', 'WORD', 'TEXT']);
}}

Scene = PhysicalLine*

PhysicalLine
  = text:$[^\n\x00]* "\x00" [^\n]* "\n"? { return text; }
  / $([^\n\x00]* "\n")
  / $[^\n\x00]+

Words = [ \t:]* Blank* words:(word:Word Blank* { return word; })* Comment? { return words; }
Word = Quoted / Bare
Quoted = '"' text:$[^"]* '"'? { return { text, quoted: true }; }
Bare = text:$([^ \t\r\n"#] [^ \t\r\n]*) { return { text, quoted: false }; }
Blank = [ \t\r\n]
Comment = "#" .*

Signature = forms:Form|1.., " | "| { return forms; }
Form = "{camera} "? items:Items { return items; }
Items = Item|.., " "|
Item = term:Term star:"*"? { return { ...term, star: star !== null }; }
Term
  = "[" group:Items "]" { return { kind: 'optional', group }; }
  / "(" choices:Keyword|1.., "|"| ")" { return { kind: 'choice', choices }; }
  / text:Keyword { return { kind: types.has(text) ? 'type' : 'keyword', text }; }
Keyword = $[^ \t\r\n\[\]()*|{}]+
