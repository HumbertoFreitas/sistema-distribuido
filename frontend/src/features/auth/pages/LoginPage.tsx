import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import prato from "@/assets/prato-grelhado.jpg";
import { BrandMark } from "@/shared/components/BrandMark";
import { Button } from "@/shared/components/ui/button";
import { Field } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/shared/components/ui/input-group";
import { useAuth } from "@/shared/contexts/AuthContext";
import { ProtectedRoute } from "@/shared/routes/ProtectedRoute";
import { isApiError } from "@/shared/types/api";

export function LoginPage() {
  const { session, loading, error, login } = useAuth();
  const navigate = useNavigate();
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const pending = useRef(false);
  const [feedback, setFeedback] = useState<{ message: string; usuario?: boolean; senha?: boolean } | null>(null);
  useEffect(() => { document.title = "Entrar · Sabor & Arte"; }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    if (!usuario.trim() || senha === "") {
      setFeedback({ message: !usuario.trim() ? "Informe seu usuário." : "Informe sua senha.", usuario: !usuario.trim(), senha: senha === "" });
      return;
    }
    pending.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const sessao = await login(usuario.trim(), senha);
      navigate(`/${sessao.usuario.role}`, { replace: true });
    } catch (cause) {
      setFeedback(isApiError(cause) && cause.status === 401
        ? { message: "Usuário ou senha inválidos. Confira os dados e tente novamente.", usuario: true, senha: true }
        : { message: "Não foi possível entrar. O servidor está indisponível no momento. Confira a conexão e tente novamente." });
    } finally {
      pending.current = false;
      setSubmitting(false);
    }
  }

  if (loading || error) return <ProtectedRoute />;
  if (session) return <Navigate to={`/${session.usuario.role}`} replace />;
  return <div className="grid min-h-dvh lg:grid-cols-2">
    <a className="skip-link fixed top-2 left-2 z-50 -translate-y-24 rounded-lg bg-primary px-4 py-3 text-primary-foreground focus:translate-y-0" href="#conteudo">Ir ao conteúdo</a>
    <section className="flex flex-col justify-center bg-muted px-6 py-5 lg:px-[8vw] lg:py-[8vh]" aria-label="Sabor & Arte — restaurante">
      <BrandMark />
      <h2 className="mt-7 hidden font-serif text-[44px] leading-[1.12] tracking-tight lg:block">O salão e a cozinha.<br /><em className="text-primary">No mesmo ritmo.</em></h2>
      <p className="mt-5 hidden max-w-[35ch] text-sm leading-7 text-muted-foreground lg:block">Da primeira escolha à última rodada, cada pedido encontra o seu caminho.</p>
      <img src={prato} alt="Prato de carne grelhada com legumes e acompanhamentos" width={1100} height={734} fetchPriority="high" className="mt-7 hidden h-[205px] w-full max-w-[410px] rounded-xl object-cover lg:block" />
      <p className="mt-8 hidden text-xs text-muted-foreground lg:block">Sabor & Arte · Gestão do restaurante</p>
    </section>
    <main id="conteudo" tabIndex={-1} className="flex items-start justify-center bg-card px-6 py-8 lg:items-center lg:p-12">
      <form noValidate onSubmit={submit} aria-labelledby="login-heading" aria-busy={submitting} className="w-full max-w-[360px] space-y-6">
        <div><h1 id="login-heading" className="text-[28px] leading-tight font-semibold tracking-tight">Entre para o atendimento.</h1><p className="mt-2 text-sm text-muted-foreground">Use seu usuário e sua senha.</p></div>
        <Field><Label htmlFor="login-user">Usuário</Label><Input id="login-user" name="username" className="min-h-12" value={usuario} onChange={e => { setUsuario(e.target.value); setFeedback(null); }} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" required disabled={submitting} aria-invalid={feedback?.usuario || undefined} aria-describedby={feedback?.usuario ? "login-error" : undefined} /></Field>
        <Field><Label htmlFor="login-pass">Senha</Label><InputGroup className="min-h-12">
          <InputGroupInput id="login-pass" name="password" className="min-h-12" type={visible ? "text" : "password"} value={senha} onChange={e => { setSenha(e.target.value); setFeedback(null); }} autoComplete="current-password" enterKeyHint="go" required disabled={submitting} aria-invalid={feedback?.senha || undefined} aria-describedby={feedback?.senha ? "login-error" : undefined} />
          <InputGroupAddon align="inline-end"><InputGroupButton className="min-h-11 min-w-11" aria-label={visible ? "Ocultar senha" : "Mostrar senha"} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}</InputGroupButton></InputGroupAddon>
        </InputGroup></Field>
        {feedback && <p id="login-error" role="alert" className="text-sm text-destructive">{feedback.message}</p>}
        <Button type="submit" disabled={submitting} className="min-h-12 w-full">{submitting ? "Entrando…" : "Entrar"}<ArrowRight aria-hidden="true" /></Button>
      </form>
    </main>
  </div>;
}
