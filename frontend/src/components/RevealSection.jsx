import useReveal from '../hooks/useReveal';

export default function RevealSection({ children, as: Tag = 'section', className = '', ...props }) {
  const ref = useReveal();
  return (
    <Tag ref={ref} className={`reveal ${className}`} {...props}>
      {children}
    </Tag>
  );
}
