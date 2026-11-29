// Synthetic submission with the inventory shape and request size of #52.
export const number = 902;
export const id = 'large-synthetic-candidate';
export const repository = 'https://github.com/example/' + id;

const paragraph = (heading, sentence, times) => heading + '. ' + Array(times).fill(sentence).join(' ');
export function largeCandidate() {
  return {
    id, github_url: repository, name: 'Large synthetic candidate', category: 'Other', author: 'Fixture', tags: ['synthetic'],
    description: 'Validates large registry submissions without using production content.',
    details: {
      documentationUrl: repository+'#readme', transport: 'stdio', transports: ['stdio','http'],
      installations: [
        {title:'Windows client',os:'Windows',transport:'stdio',config:{mcpServers:{fixture:{
          command:String.raw`C:\Program Files (x86)\MCP Fixture\fixture.exe`,args:['--workspace','C:\\Fixture Workspace'],
        }}}},
        {title:'macOS client',os:'macOS',transport:'stdio',config:{servers:{fixture:{
          command:'/Applications/MCP Fixture.app/Contents/MacOS/MCP Fixture',args:['--local'],
        }}}},
        {title:'Private loopback',transport:'http',config:{localEndpoint:'http://127.0.0.1:3910/mcp'}},
      ],
      tools:Array.from({length:34},(_,i)=>({name:'synthetic_tool_'+i,
        description:paragraph('Capability '+i,'Returns fixture records after checking local permissions and selecting a matching test entry',4)})),
      security:Array.from({length:29},(_,i)=>paragraph('Security note '+i,'Review the local workspace boundary and keep example files separate from real project data',4)),
      prerequisites:Array.from({length:12},(_,i)=>paragraph('Prerequisite '+i,'Install the fixture runtime and reserve the configured loopback port before starting the client',3)),
    },
  };
}

export function candidateForm(candidate, fields) {
  const data = new URLSearchParams({
    ...fields, useAdvanced:'yes', candidateJson:JSON.stringify(candidate,null,2),
  });
  const missing = 57504 - data.toString().length;
  if (missing < 0) throw new Error('Synthetic candidate exceeds the intended test size');
  data.set('candidateJson',data.get('candidateJson')+' '.repeat(missing));
  return data.toString();
}
