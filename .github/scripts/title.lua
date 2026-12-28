-- The article list reads the generated HTML <title>.
function Pandoc(doc)
  if pandoc.utils.stringify(doc.meta.title or ''):match('%S') then
    return doc
  end
  doc.meta.title = nil
  for _, block in ipairs(doc.blocks) do
    if block.t == 'Header' and pandoc.utils.stringify(block.content):match('%S') then
      -- Keep the heading in place without printing it twice.
      doc.meta.pagetitle = pandoc.MetaInlines(block.content)
      return doc
    end
  end
  local filename = PANDOC_STATE.input_files[1]:match('([^/]+)%.tex$')
  doc.meta.title = pandoc.MetaString((filename:gsub('[-_]+', ' ')))
  return doc
end
