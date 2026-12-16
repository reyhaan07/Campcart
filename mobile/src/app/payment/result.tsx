import { useEffect } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Loading } from "@/components/ui";

/** Landing route for campcart://payment/result. Android also delivers the payment page's redirect as a
 *  deep link (besides returning it to the in-app browser session), so send the buyer to the order. */
export default function PaymentResult() {
  const { order, status } = useLocalSearchParams<{ order?: string; status?: string }>();
  useEffect(() => {
    if (order) router.replace({ pathname: "/order/[id]", params: { id: order, payment: status ?? "" } });
    else router.replace("/orders");
  }, [order, status]);
  return <Loading />;
}
