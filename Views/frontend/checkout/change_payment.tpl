{extends file="parent:frontend/checkout/change_payment.tpl"}

{block name='frontend_checkout_payment_headline'}
    {$smarty.block.parent}
    <input type="hidden" value="{url controller=NovalPayment action=deleteCard forceSecure}" name="nnDeleteUrl" id="nnDeleteUrl">
    <input type="hidden" value="{$sUserData.additional.user.customernumber}" name="nnCustomerId" id="nnCustomerId">
{/block}
    
{* Method Description *}
{block name='frontend_checkout_payment_fieldset_description'}
	{if $payment_mean.name|strstr:"novalnet"}
		<div class="method--description is--last">
			{$name = "frontend_payment_name_"|cat:$payment_mean.name}
			{$paymenName = ''|snippet:$name:'frontend/novalnet/payment'}
			{if $nnConfig['novalnet_payment_logo_display']}
				<img class="nn-image" src={link file="frontend/_public/src/img/{$payment_mean.name}.png"} alt="{$paymenName}" title="{$paymenName}" />
			{/if}
		</div>
	{else}
		{$smarty.block.parent}
	{/if}
{/block}  

{block name='frontend_checkout_payment_fieldset_template' append}
    {if $nnCcdPayment == $payment_mean.name && $payment_mean.id == $form_data.payment}
        <div class="novalnet-ccd"
             data-payment="{$payment_mean.name|escape}"
             data-allow-b2b="{if $payment_mean.name == 'novalnetinvoice' || $nnConfig["{$payment_mean.name}_allow_b2b"]}1{else}0{/if}"
             data-company="{$sUserData.billingaddress.company|default:''|escape}"
             data-secci-url="{url controller=NovalPayment action=secciContract fullPath=false}">
            <div id="{$payment_mean.name|escape}-ccd-info" tabindex="-1" hidden="hidden"></div>
        </div>
    {/if}
{/block}
