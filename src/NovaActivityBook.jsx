import {BookOpen} from 'lucide-react';
import './nova-activity-book.css';

export default function NovaActivityBook({active=false,label='Nova is working',detail='',className=''}){
 return <div className={'nova-activity-book '+(active?'is-working ':'')+className} role="status">
  <span className="nova-activity-book-mark" aria-hidden="true"><BookOpen size={22} strokeWidth={1.7}/><i/><b/></span>
  <span className="nova-activity-book-copy"><strong>{label}</strong>{detail&&<small>{detail}</small>}</span>
 </div>;
}
